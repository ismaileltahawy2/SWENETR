# SWENETR P0 Security and Commerce Remediation Plan

**Prepared:** 2026-10-19  
**Working branch:** `fix/p0-security-and-commerce`  
**Base:** `main`  
**Safety rule:** no direct changes to `main`; no production deployment, production D1 migration, secret changes, or real financial actions during remediation.

## Objectives
1. Protect account/session boundaries and merchant/customer data.
2. Make order creation, inventory changes, cancellation, and status transitions correct under failure and concurrency.
3. Establish a verified, additive database schema path without risking preview/production data.
4. Make automated checks run on pull requests and treat missing CI evidence as unverified, never as success.
5. Preserve existing UI and routes unless a tested fix requires a change.

## Priority order and acceptance criteria

### P0-A — Baseline and branch safety
- Capture the exact base commit and review open draft PRs and current workflow configuration.
- Keep all remediation commits on this branch; use a draft PR for review.
- Acceptance: no changes to `main`, no deployment, and each change has a reproducible verification record.

### P0-B — Database schema and migration safety
- Compare every SQL query in `src/lib/api/commerce.functions.ts` with schema definitions and constraints.
- Review the additive schema proposed in draft PR #7, including foreign keys, role values, money units, order states, indexes, and migration ordering.
- Confirm the platform's actual D1 migration behavior and whether preview and production share a database before any migration is applied.
- Acceptance: clean in-memory SQLite schema tests pass; migration is additive and repeatable; production schema state is verified separately before any deployment decision.

### P0-C — Order/inventory integrity
- Test insufficient stock, simultaneous orders for the last units, failed order insertion, and exact one-time stock restoration.
- Test allowed order transitions only: pending -> accepted -> fulfilled, and pending/accepted -> cancelled; reject repeated or invalid transitions.
- Confirm stock decrement and order/event creation are atomic for the actual D1 runtime.
- Acceptance: no overselling, no stock restoration more than once, no orphaned order events, and tests cover failure paths.

### P0-D — Authorization and session security
- Verify every merchant-only function checks the authenticated server-side role and scopes reads/writes to the authenticated merchant.
- Test cross-merchant product deletion/order mutation, customer/supplier attempts to use merchant endpoints, invalid/expired sessions, logout invalidation, and login throttling.
- Review session token generation/cookie attributes and rate-limit key behavior without exposing secrets or personal data.
- Acceptance: negative authorization tests fail closed; no account can access another merchant's records.

### P0-E — CI and source-level verification
- Ensure pull requests targeting `main` run the verification workflow.
- Run `bun run check:ui`, `bun run check:adapted`, `bun run typecheck`, `bun run test`, and `bun run build` in CI.
- Acceptance: all checks pass on the exact remediation head commit. No test is reported as passed unless a run result is available.

### P1 — Login and production access
- Retest customer, supplier, and merchant login/session redirects and dashboard authorization.
- Investigate the reported Higgsfield passkey/login loop separately from source-level routing; do not call it fixed without a real production browser test.
- Acceptance: documented production smoke test for home, login, account creation, merchant dashboard, and logout when authorized access is available.

### P1 — Product and public-form behavior
- Verify product create/list/search/delete ownership and public contact/suggestion rate limiting.
- Test boundary values and the observed validation error (including the reported “value must be <=” case) against the exact failing request and schema.
- Acceptance: valid flows succeed, invalid inputs return understandable errors, and deleted products are not publicly listed.

### P2 — Product readiness and UX
- Correctly scope language support to languages actually translated; add localization coverage before claiming full multilingual support.
- Label synthesized welcome tones as a prototype or replace them with approved original audio; respect browser autoplay restrictions.
- Retest mobile/desktop parity, counters, search, merchant-only controls, and cinematic black/gold presentation after functional changes.

## Known evidence at plan creation
- Draft PR #7 (`fix/auth-role-redirect-2026-10-19`) is open, unmerged, and not deployed. It proposes role-aware login redirects, an additive commerce schema, schema tests, and a pull-request workflow trigger.
- `migrations/0001_init.sql` on `main` is currently comments/example only; a fresh database may lack tables required by server functions. Actual deployed D1 state has not been inspected.
- The existing source contains rate limiting, role checks, merchant-scoped product deletion, conditional stock decrement, and guarded order status transitions, but these controls require runtime tests, including concurrency and failure-path tests.
- The repository readiness audit reports an earlier adaptation-contract CI failure on `hosting/cloudflare-staging-prep`; it is not proof of the current `main` head's status.
- A previous static/in-memory smoke check described in PR #7 is not equivalent to running the committed Bun tests, a full build/typecheck, D1 migration, or production smoke tests.

## Change log
- 2026-10-19: Created this remediation plan on `fix/p0-security-and-commerce`. No production resources were changed.


## Resume checkpoint — 2026-10-19 21:15Z

This checkpoint supplements the initial plan above and records later evidence/owner-approved requirements. Historical statements in the initial plan describe what was known at that time; use this section for the current sequence.

### Repository and release state verified during resume

- Repository default branch is `main`. Do not commit directly to `main`, merge a PR, deploy, apply production migrations, change secrets, or make real-money movements during this remediation.
- `fix/p0-security-and-commerce` began as a separate branch one documentation commit ahead of `main`; code-level remediation is now being continued on that branch.
- Draft PR #7 (`fix/auth-role-redirect-2026-10-19`) remains open and unmerged. Its PR description reports run #115 passed on commit `3bb97cd65c1647076a9df491a990baacf9d47050`; its later IP-wide login-limit commit `173c67c48e6cf6b5fac638627c50b508c09ee21d` was described as run #116 in progress at the time of the PR text. Recheck the current run result rather than assuming it passed.
- Draft PR #8 (`feat/primary-secondary-accounts`) remains open and unmerged. It is documentation-focused and includes owner-approved referral and account-separation requirements.
- Read-only production observations recorded in PR #7 report migration history through `0004_storefront_taxonomy_feedback.sql`, zero sampled consistency anomalies at the inspection time, and differences between live D1 and repository migration files. These observations do not authorize a migration.
- The live Higgsfield site's tested public routes previously returned `401 unauthenticated`; authenticated browser acceptance remains outstanding. Do not treat CI success or database consistency as resolution of this blocker.

### Owner-approved requirements now included in the implementation plan

1. **Commission accounting:** 1.00% total ceiling on a qualifying transaction; 0.60% SWENETR allocation and no more than 0.40% in aggregate referral rewards. Use exact integer minor-unit arithmetic, weights `1:2:4:...` for a finite eligible chain, round down per generation, and record any remainder without silently reallocating it.
2. **Referral signup:** optional direct signup or signup via a valid referral link. The invitee chooses their own role; registration alone never earns a reward.
3. **Referral privacy and role separation:** team/workspace membership is distinct from referral attribution. The referrer may see only a masked display derived from the existing name (example `ا**دم***د`) and minimum permitted referral status; do not expose full names, contact data, internal IDs, per-user sales/orders/products, or per-invitee monetary commission. Enforce this server-side, not merely in UI.
4. **Restricted surplus category — “فائض ميزانية”:** future-stage, credit-only recording of eligible commission-allocation residuals and other approved surpluses; no electronic debit, transfer, spending, disbursement, or reallocation by the app/API/agents. Future separate bank account is an intention, not a current integration. Exclude it from ordinary operating-budget available-to-spend totals while preserving legally required accounting, tax, audit, and reconciliation records. Actual disposition remains outside application controls and reserved to the owner.
5. These are **approved requirements, not live features**. Do not implement a payout, bank integration, financial movement, production schema change, or deployment as a side effect of documenting them. Legal/tax/payment-provider release gates remain mandatory.

### Execution order from this checkpoint

- **P0-1 — Verify the exact remediation head:** obtain a draft PR/CI run targeting `main`; run `bun run check:ui`, `bun run check:adapted`, `bun run typecheck`, `bun run test`, and `bun run build` on that exact head. A source edit without a completed run is not “verified.”
- **P0-2 — Authentication and public-write hardening:** keep account+initial-session creation atomic; enforce both per-IP and per-IP/per-email login limits; throttle public order creation; test role-aware redirects for new and existing sessions. These source-level changes require CI confirmation and later authorized browser verification.
- **P0-3 — Commerce integrity:** validate database-side monetary/quantity guards, inventory decrement, cancellation stock restoration idempotency, legal state transitions, and event atomicity. Use isolated test databases only; no production migration.
- **P0-4 — Server-side authorization/privacy tests:** cover cross-merchant access, customer/supplier access to merchant-only actions, and the future referral dashboard's data-minimization contract. Do not expose referral private data until these tests exist.
- **P1 — Live access diagnosis:** isolate Higgsfield's 401 with an authenticated/anonymous browser flow and provider-side visibility/auth settings. Keep Cloudflare as a separately gated staging path; do not switch hosts or migrate live data until isolated D1, backup/export, compatibility, rollback, and end-to-end acceptance are proven.
- **P1 — Product and UX regressions:** reproduce the exact “value must be <=” validation failure; verify product search/delete ownership, public counters, contact/suggestions throttling, mobile/desktop parity, and translated-language claims.
- **P2 — Feature implementation:** only after P0 stability, implement referral attribution/dashboard privacy, the commission ledger, and the surplus-category ledger in a separate reviewed phase. Real-money payouts and any bank integration stay blocked pending legal/tax review and licensed-provider confirmation.

### Code-level work resumed on this branch

- `src/lib/api/commerce.functions.ts`: account creation and initial session are now submitted as a single database batch; login now has an IP-wide 40-attempt/15-minute ceiling in addition to the 10-attempt per-IP/per-email ceiling; public order submissions now have a 10-attempt/15-minute IP-derived ceiling.
- `src/routes/login.tsx`: an already-authenticated session now routes merchants to `/dashboard` and customers/suppliers to `/`, matching the successful-login path.
- `scripts/check-adaptation.mjs`: added a static guard for the existing-session role redirect.
- **Verification status at checkpoint:** source changes were committed to this branch, but CI has not yet been confirmed for these new commits. No production deployment, production database write/migration, secret change, merge, or payout was performed.


## Live CI findings and follow-up — 2026-10-19 21:26Z

- The workflow trigger was corrected on this feature branch to run on pushes to `fix/p0-security-and-commerce` and pull requests targeting `main`. It is not yet present on `main`; do not claim the base branch's workflow policy has changed.
- First exact-head CI run #125 (commit `3c0aa69117edf4a887cfa7f1d50a85cac64f742c`) reported UI contract and adaptation checks passing, typecheck passing, and the automated test suite failing 2 of 11 tests:
  - `tests/commerce-security.test.ts` asserted the old registration-IP limiter expression after the implementation was made conditional on a trusted edge IP.
  - `tests/landing-contract.test.ts` still expected the legacy `previewMode` template in `/app`, while `src/routes/app.tsx` intentionally redirects the legacy template to the real dashboard to avoid exposing mock workspace UI.
- Both tests were updated to assert the current intended contracts, not to suppress failures. New CI runs #126–#128 are queued/in progress for commits `4caa95576b6670103b06e8699a9581bf566a7081` and `307f1df19f41ab60577d1d35fc0ad805ddd27d2d`; recheck final conclusions before calling the suite green.
- A source review found a deployment compatibility hazard: treating a missing trusted IP as the literal `unknown-ip` would put all buyers into one shared rate-limit bucket. `requestIp()` now returns null when Cloudflare's edge-provided `cf-connecting-ip` header is absent. Per-IP limits are applied only when that trusted header exists; login retains a per-email limit without it. **Release gate:** before production, confirm the actual hosting provider supplies a trusted client-IP header or add a provider-specific trusted-edge strategy / other abuse controls. Do not trust arbitrary `X-Forwarded-For` input.
- Static adaptation checks now assert atomic account/session creation, IP-wide and per-email login limits, clearing applicable counters after successful login, public order rate limits when a trusted IP is available, and no global shared unknown-IP bucket.
- Current latest code/test commits are on the same isolated branch and remain unmerged. No production deployment, production DB write/migration, secrets change, bank connection, or payment was performed.


## Verification checkpoint — 2026-10-19 21:28Z

- GitHub Actions run #135 for commit `aa0f8e64f654e488239fd3c54e98fa96ca884135` has completed the UI contract, adaptation contract, TypeScript typecheck, automated test suite, and production bundle build successfully. The run was observed in its final post-job cleanup step; verify its final conclusion before release decisions.
- This is source-level CI only. It does not verify the live Higgsfield login path, provider-supplied client IP, production D1, real order lifecycle, or external payment flows.
- An additional security review found that clearing the IP-wide login counter after a successful login would weaken spray resistance. The code now clears only the email-specific counter and preserves the shared IP budget; the adaptation guard explicitly rejects resetting the IP-wide counter on success.
- PR #9 remains a draft targeting `main`; no merge or deployment has been performed.


## Commerce integrity review — 2026-10-19 21:32Z

- Reviewed `commerce.functions.ts` against migrations `0002_commerce_core.sql`, `0003_rate_limits.sql`, and `0004_storefront_taxonomy_feedback.sql`. The latter adds the `deleted_at` column used by product listing/deletion; the rate-limit table is present in its migration.
- Expanded `tests/commerce-security.test.ts` on commit `16ac333a144b7306f633f9917f02b82c404da060` with source-contract checks for conditional stock decrement, order/event insertion guards, cancellation restoration guard, and merchant-scoped product/order reads.
- CI for the exact head is currently in progress: run #139 https://github.com/ismaileltahawy2/SWENETR/actions/runs/39328191083. Do not call the new checks green until this run has a completed success conclusion.
- Important verification limitation: these added checks inspect source text; they do not simulate concurrent D1 transactions, statement-failure rollback, or real database `changes()` semantics. Those runtime cases remain acceptance blockers before production. No migrations were applied, and no production data was changed.
- Next: obtain the exact-head CI result, then add isolated runtime/database tests if the repository's available test dependencies support them; separately test merchant role/session negative cases. Keep PR #9 draft and do not deploy/merge.


### Exact-head verification result — 2026-10-19 21:33Z

- CI runs #138 and #139 completed successfully for code/test commit `16ac333a144b7306f633f9917f02b82c404da060`.
- Verified job steps: UI contract, SWENETR adaptation contract, TypeScript typecheck, automated tests, and production bundle build — all successful.
- Run #139: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39328191083
- This confirms the repository checks pass for the tested source revision only. It does not substitute for database-runtime concurrency/rollback tests, production smoke tests, or authenticated browser testing.


## Public data minimization and SQLite runtime tests — 2026-10-19 21:39Z

- Removed internal product owner IDs from the public product-list response and internal user IDs from the public merchant-search response. Updated the storefront type/key accordingly.
- Added a source contract test that asserts those internal IDs stay absent from public result projections.
- Added `tests/commerce-runtime.test.ts`, which applies repository migrations 0001–0004 to an in-memory SQLite database and exercises conditional inventory decrement/order/event insertion, zero-stock failure, cancellation stock restoration idempotency, and merchant-scoped order status updates.
- Latest source CI run #149 on commit `43f213f681ae382606ddf577365c64f37604d968` completed successfully, including UI contract, adaptation contract, TypeScript, tests, and production build: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39328920041
- The new runtime test file was added afterward in commit `5c58281189b0d8e2baa6b8194854dcea827bed83`; it has not yet passed CI. The tests use SQLite in-memory, not Cloudflare D1 itself, and sequentially exercise stale-read conditional SQL rather than proving a truly parallel production race. Treat the new tests as pending until the exact-head run completes.
- No production database, migrations, secrets, live deployment, or financial operations were changed. PR #9 remains draft and unmerged.


### SQLite test harness correction — 2026-10-19 21:41Z

- The first CI run after adding the in-memory SQLite tests failed in test setup because migration `0001_init.sql` contains comments/examples only; Bun SQLite rejects executing a comment-only SQL string as an empty query. The other checks and typecheck passed; the new runtime tests did not reach their assertions.
- Corrected the harness to skip empty/comment-only migration text before calling SQLite `exec`. This is a test harness fix, not a production schema change.
- Follow-up exact-head CI for commit `208e6be81705905ae917edbdf1808c4df5c95c29` is pending. Do not mark runtime tests successful until the run completes.


## Exact-head CI result and account inactivity / death policy — 2026-10-19 21:58Z

### CI result
- GitHub Actions run #158 for commit `641416918a595ac629506e4195bff3aefc457bbf` completed successfully. UI contract, SWENETR adaptation contract, TypeScript typecheck, automated tests, and production bundle build all passed: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39329871621
- The earlier SQLite harness failure was caused by an over-escaped comment-stripping regex; the corrected regex allowed the exact-head suite to pass.
- Scope limitation remains: `tests/commerce-runtime.test.ts` executes SQL behavior in isolated in-memory SQLite and does not invoke the application's actual production D1 functions. It is not a true D1 integration/concurrency test and does not prove production race behavior or rollback semantics.
- Public product and merchant responses now omit internal account identifiers in their selected projections, with a source-contract test. This is not a substitute for a complete API/privacy audit.
- No merge, deployment, production migration, secrets change, bank connection, or money movement occurred.

### Proposed account inactivity and deceased-user claims policy (legal review required; not implemented)
The project owner requested that the following policy be considered for future design. It is recorded as a proposal, not an enabled runtime feature:

1. After three months without a login, restrict/suspend access and move the account into a recovery archive for a further six months.
2. At nine months from the last login, initiate permanent account termination/deletion only under a published, legally reviewed retention and deletion policy, preserving records that must legally remain.
3. The proposal asks that remaining deposited balances be moved to the separately restricted “فائض ميزانية” category after the stated period and that claims then be barred. **This transfer/forfeiture and the claim cutoff are blocked pending qualified Egyptian legal advice and confirmation of applicable CBE/FRA, consumer-protection, payment-provider, civil-inheritance, accounting, and data-protection requirements.** Inactivity or account deletion must not be treated as proof that a user's funds become company property. Until legal authority is established, funds must remain segregated/recorded as user liabilities and handled under the applicable safeguarded-funds/unclaimed-balance process.
4. For a reported death, freeze withdrawals and sensitive account changes while the report is verified; keep a documented, auditable case process. The request proposes allowing a first-degree relative to submit a claim with supporting documents and proof of entitlement, and mentions a deposit/settlement fee after six months. A first-degree relationship alone may not establish sole legal entitlement: require the legally sufficient inheritance/probate/authorization documents applicable to the case and avoid charging a fee unless counsel confirms it is lawful, disclosed, proportionate, and permitted by the payment provider.
5. The requested nine-month cutoff for heirs' claims and transfer of the deceased user's funds to “فائض ميزانية” are also blocked pending legal review. Death, inactivity, and the archive timer must not automatically extinguish legal heirs' rights or authorize an application-controlled transfer.
6. Implementation design, if approved after legal review: separate account lifecycle state from balance/ledger state; use server-side scheduled state transitions with idempotency, audit events, notice attempts, recovery/appeal handling, identity verification, legal holds/disputes, and a manual dual-control review for death/estate claims. Never let the app/API/agents debit or transfer the restricted surplus category. Keep legally required accounting, tax, audit, and reconciliation records even if the category is excluded from operating-budget available-to-spend totals.
7. Before any implementation, counsel must define what counts as “login” versus other verified account activity, when each clock starts/stops, notice channels and periods, account recovery, data deletion exceptions, treatment of pending orders/refunds/disputes, unclaimed funds, deceased-user verification, eligible claimants, fees, and lawful destination/ownership of balances.

Official starting point for Egyptian regulatory review: the Central Bank of Egypt's banking laws page lists Law No. 194 of 2020 and related banking regulations (https://www.cbe.org.eg/ar/laws-regulations/laws/banking-laws). This reference is not a legal conclusion that the proposed forfeiture is permitted.

- Status: requirements captured for planning only; no lifecycle job, account freeze, funds transfer, fee, heir-claim workflow, or surplus-ledger behavior was implemented.


## Verification update — 2026-10-19 22:04Z

- GitHub Actions run #164 completed successfully on the then-current branch head after adding a source-contract test for the minimum product price: UI contract, adaptation contract, TypeScript typecheck, automated tests, and production bundle build all passed. Run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39332133952
- The create-product validator now requires `price >= 0.01 EGP` before conversion to integer minor units, preventing a positive sub-piastre input from rounding to a zero-price product. A source-contract test checks the minimum and conversion path.
- Scope warning: source-contract tests assert source patterns; `tests/commerce-runtime.test.ts` independently reproduces SQL logic in in-memory SQLite. Neither test suite directly invokes deployed D1-backed handlers, proves D1's production transactional behavior, nor creates genuinely concurrent requests. Keep production race-safety unverified until isolated integration tests exercise the actual handler/query path and D1-compatible semantics.
- Remaining release gate: rate limits for registration, public orders, and public messages rely on a trusted `cf-connecting-ip` header. If the production provider does not supply a trusted value, these public endpoints currently have no IP-wide limit. Verify provider behavior and add provider-specific abuse controls before release.
- No merge, deployment, production migration, secret modification, bank connection, or funds transfer was performed.


## Follow-up verification — 2026-10-19 22:12Z

- CI runs #172 (push) and #173 (pull request) passed on commit `eb02ef091e3ec4e7cfdf354b52d101bb3fafab81`: UI contract, adaptation contract, TypeScript, automated tests, and production build. PR workflow: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39332984484
- Public checkout now rejects products that are active but have no `owner_id`, preventing new orders that have no merchant account to fulfill them. An additional source-contract test was added afterward; its exact-head CI run is pending.
- Login attempts for unknown emails now use a fixed dummy salt for the PBKDF2 work path and email input is capped at 180 characters. This reduces one timing-based account-enumeration signal; it is not a formal constant-time guarantee.
- Remaining release blockers: verify trusted edge IP behavior or implement provider-specific throttling for registration/public order/public message endpoints; obtain real D1 handler/integration and concurrency coverage; perform authenticated production browser acceptance. No merge or deployment was performed.


### Exact-head verification — 2026-10-19 22:14Z

- Run #175 completed successfully for code/test commit `bd332b89e9b0d485e659ccf342db4f9eadee398d`; all five verification steps passed, including the new checkout-owner source-contract test. https://github.com/ismaileltahawy2/SWENETR/actions/runs/39333327515
- Run #176 also completed successfully on the then-current branch head `7e585209cbb43320e2bf370bca09804849a1d290`, including the audit-document update. https://github.com/ismaileltahawy2/SWENETR/actions/runs/39333359500
- The order-owner guard is verified by source-level CI, not by live D1 or production checkout. Remaining release blockers listed above still apply.


### Follow-up verification — 2026-10-19 22:18Z

- CI runs #178 (push) and #179 (pull request) passed on commit `7c48cb1a7496614646f5ae63e524825a4a00e4e7`: UI contract, adaptation contract, TypeScript typecheck, automated tests, and production bundle build. PR run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39333771274
- Extended the isolated SQLite SQL-semantics harness with checks for ownerless demo-product checkout and invalid/repeated order state transitions. These are additional test-helper checks only; the harness still does not execute the production handler or exercise concurrent requests/D1.
- No merge, deployment, production migration, secret modification, bank connection, or funds transfer was performed.


### Follow-up verification — 2026-10-19 22:20Z

- CI runs #182 (push) and #183 (pull request) passed on commit `c2c802a155f8b6af6bf9b5fbd1d306ab99d6554c`: UI contract, adaptation contract, TypeScript typecheck, automated tests, and production bundle build. PR run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39334160268
- Public storefront query now excludes products with `owner_id IS NULL`, matching the checkout guard that rejects products without a merchant owner. A source-contract test asserts the filter. This prevents the public product list from offering unorderable ownerless seed/demo entries; source-level CI does not prove the live catalog's complete behavior.
- Read-only production probes against `/`, `/login`, `/dashboard`, and `/robots.txt` each returned HTTP 401 with body `{"error":"unauthenticated"}`. Higgsfield status reports the website as deployed, but these probes confirm the public-access issue remains unresolved. Do not deploy code as a presumed fix; first identify whether the 401 is imposed by the hosting/access layer or the application.
- No merge, deployment, production migration, secret modification, bank connection, or funds transfer was performed.


### Follow-up verification — 2026-10-19 22:22Z

- CI run #185 passed all verification steps on commit `6f73f2903df621380d9c41b558f8d3e898446026`: UI contract, adaptation contract, TypeScript typecheck, automated tests, and production bundle build. Run: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39334318866
- Expanded read-only live probes to include `/brand/swenetr-wordmark.svg`, `/favicon.ico`, `/assets/`, `/robots.txt`, and `/sitemap.xml`; all returned HTTP 401 with JSON body `{"error":"unauthenticated"}`. Since even static-asset paths are blocked, the evidence points toward a shared hosting/edge access gate or site-level routing configuration rather than a single page component. This is evidence, not definitive proof of the layer responsible.
- Do not deploy blindly: the next safe action is to inspect the current website's access/deployment settings and repository association through the hosting controls, then retest after a verified configuration change.
- No merge, deployment, production migration, secret modification, bank connection, or funds transfer was performed.


### Follow-up verification — 2026-10-19 22:23Z

- CI run #186 passed on audit update commit `9cc96e32e057d06eb0dd48f25d1d040e4209dbf3`: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39334592212
- Higgsfield reports the website as deployed at the expected URL, but read-only HTTP probes continue to return `401 {"error":"unauthenticated"}` even for static assets. The website repo checkout contains no explicit application-level auth middleware in `src/server.ts`; this supports escalating investigation to site/edge access configuration, without proving the exact source of the response.
- The Higgsfield sandbox checkout is on `fix/landing-contract-copy` and has no `bun` executable, so a duplicate local test run could not start there. GitHub Actions is the verified source for build/test results; no local test success is claimed.
- No deploy, merge, production configuration mutation, secret change, or live database mutation was performed.
