# SWENETR repository status

Last updated: 2026-10-18

## Source migration

- Status: **Source files imported into the private GitHub repository**.
- Repository: https://github.com/ismaileltahawy2/SWENETR
- The recursive Git tree was verified after import: 757 entries, including the root `package.json`, `wrangler.jsonc`, database migration SQL files, workspace packages, scripts, tests, and `docs/SWENETR-MASTER-PLAN.md`.
- The one-time import workflow was removed after the successful run.
- This is a source-code migration, not a production deployment or a database-data migration.

## Validation

- Before transfer, the source checkout passed the UI contract check, TypeScript generation/typecheck, and Vite production build.
- The GitHub Actions import job completed successfully, including archive checksum verification and source copy/push.
- A separate build executed from the GitHub repository has **not yet been verified**.
- The live Higgsfield URL still requires independent production access testing; do not claim the 401/login issue is resolved.

## Safety and production data

- Production database contents, customer data, access tokens, private keys, and environment secret values were not intentionally included in the source archive.
- Runtime secrets and production database configuration must be set up separately in the eventual hosting environment.
- Do not run destructive tests against the production database. Plan and verify database migrations separately before switching hosting.

## Project identity

SWENETR — SMART TRADE NETWORK.

Arabic definition: «شبكة تجارة ذكية تربط التجار والموردين والعملاء وتجد مسارات بديلة لإتمام البيع».

Historical first milestone: «ولادة الفكرة واختيار الاسم» — 1 October 2026.


## 2026-10-18 comprehensive audit update
- Master plan now links the cumulative conversation/architecture audit at docs/COMPREHENSIVE-AUDIT-2026-10-18.md.
- GitHub Actions run 39163674752 passed install, UI contract, TypeScript and production build.
- CI has been extended to run automated tests as well; inspect the newest run before claiming tests pass.
- P0 remains unresolved: live Higgsfield anonymous requests return 401; no production fix or acceptance is claimed.
- P0 security task: uploaded source archive URL appears publicly reachable; provider-supported purge and repository/history secret review remain outstanding.
- No hosting migration or production database mutation has been performed.
- Historical first milestone remains 2026-10-01 — «ولادة الفكرة واختيار الاسم».


## Supplemental verification — 2026-10-18
- GitHub Actions run 39164325783 passed install, UI contract, typecheck, automated tests (11 tests / 52 expectations), and production build.
- Production smoke check repeated: /, /login, /about, /contact, /suggestions, /policies, and /brand/swenetr-wordmark.svg all return 401 JSON unauthenticated. No fix claimed.
- Website status says deployed; type is standalone website; community listing false; configured website secret-name list empty. Evidence points toward host/platform access gating, but exact cause remains unverified.
- Source-level checks: merchant-scoped delete, homepage product/merchant search, role-specific join links, counters, categories and a Web Audio sound prototype exist. Full non-English translation and final original brand music are not complete.
- CI automated tests are now enabled and passed; docs-only commits no longer trigger redundant CI runs.
- Critical safety: Higgsfield preview and production share the same D1 database; never test/migrate preview against it without a separate database or a verified backup/rollback plan.


## Upstream escalation and security scan — 2026-10-18
- Follow-up diagnostic comment posted to open upstream issue higgsfield-ai/cli#63 (comment 6254918568); public-community listing remains disabled.
- Limited GitHub code searches found no common private-key/AWS/GitHub-token/Stripe-live-key/DATABASE_URL/x-api-key markers. This is not a comprehensive secret scan.
- The source archive CDN URL still must be treated as public; available Higgsfield tools do not physically purge the uploaded source. No claim of deletion/private access is made.


- Next hosting step documented at docs/SAFE-HOSTING-NEXT-STEP.md. Cloudflare Workers/D1 is a technically plausible free-tier candidate, but no destination database or credentials are configured; production remains untouched pending isolated staging and rollback.


## 2026-10-19 feature-branch continuation

- Feature branch: `feat/primary-secondary-accounts` (no merge/deployment).
- Added `docs/architecture/PRIMARY_SECONDARY_ACCOUNTS.md`: proposed primary/secondary workspace model, owner approval, scoped permissions, revocation, and acceptance tests.
- Added `docs/architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md`: independent referral links for customer/merchant/supplier roles and a proposed maximum three-level sale reward. Rates (0.25%, 0.125%, 0.0625%) are explicitly **unapproved proposal values**, not active promises or payouts.
- Updated `docs/SWENETR-MASTER-PLAN.md` with the cumulative architecture distinction, implementation status, priority order, and gates.
- Verified both architecture files could be fetched back from the feature branch after creation.
- No application code, database schema, production records, hosting configuration, or payout behavior was changed by these documentation commits.
- Next: inspect service/auth/schema contracts and build a testable implementation plan; any migrations must be reconciled against actual production history first. Public-site HTTP 401 remains unresolved until verified in a real authenticated/anonymous browser flow.


### 2026-10-19 — Unlimited cross-role referral growth

- Recorded the owner's requirement that eligible accounts can refer an unlimited number of legitimate users and referral trees can grow beyond three generations.
- Cross-role onboarding is valid: customers can refer merchants and merchants can refer customers; invitees choose their own role.
- Clarified that unlimited referral-network growth is distinct from the proposed maximum three reward levels per qualifying sale. Exact reward rates remain unapproved and inactive.
- Updated `docs/SWENETR-MASTER-PLAN.md` and `docs/architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md`.
- Current branch `feat/primary-secondary-accounts` contains six documentation-only commits relative to `fix/auth-role-redirect-2026-10-19`; draft PR #8 remains open and unmerged. No runtime code, production database, deployment, or payouts were changed.

### 2026-10-19 — Owner-approved fixed 1% total fee split

- Owner-defined total commission is fixed at 1% of qualifying transaction gross value, inclusive of project and referral allocations.
- Project share: 0.5% of transaction value. All referral beneficiaries combined: maximum 0.5% of transaction value, independent of referral-tree depth.
- The earlier proposed 0.25% / 0.125% / 0.0625% level schedule is superseded and must not be implemented as the active rate card. Distribution of the referral pool across eligible levels remains unspecified.
- Example recorded in the architecture: EGP 1,000 qualifying transaction → EGP 10 total fee cap, EGP 5 project share, up to EGP 5 total referral allocation.
- Documentation only: no commission code, payout, production DB, or deployment changes.

### 2026-10-19 — Financial/legal/consent compliance review

- Added `docs/compliance/FINANCIAL_LEGAL_ECONOMIC_COMPLIANCE_REVIEW.md` covering Egypt-first legal research, financial fee/reward caps, tax/accounting, payment licensing questions, consumer rights, privacy, electronic acceptance, marketing claims and launch gates.
- Requires affirmative versioned Terms acceptance and separate handling of privacy and optional marketing consents; terms do not waive mandatory statutory rights.
- Document is preliminary, not a legal opinion or compliance certification. Real-money payouts and custody/payment features remain blocked pending qualified legal/tax review and licensed-provider confirmation where required.
- Documentation only; no application code, production data, payout or deployment changes.


### 2026-10-19 — Updated commission accounting policy (owner-approved direction)

- Supersedes the earlier documented 0.5% project / 0.5% referral split: total fee ceiling is 1.00%; project share is 0.60%; aggregate eligible referral-user pool is 0.40%.
- EGP 1,000 example: EGP 10.00 total cap; EGP 6.00 project allocation; EGP 4.00 referral pool ceiling.
- Referral generations are intended to follow a geometric ratio (prior generation receives half the next), but the supplied 20/10/5 piastre example totals 35 piastres rather than the 40-piastre pool. Exact finite-chain formula/residual treatment remains a blocking owner decision.
- Added docs/architecture/COMMISSION_ACCOUNTING_AND_MONTHLY_SETTLEMENT.md covering integer-piastre arithmetic, rounding down, immutable/idempotent user ledgers, Accounting Agent requirements, reversals, reconciliation and calendar-month settlement.
- **Not implemented/live:** referral attribution engine, commission ledger, Accounting Agent, payout execution or real-money settlement. No production database, migration, deployment, or payout changes were made. Legal/tax/payment review and the unresolved generation-allocation decision remain release gates.


**Arithmetic clarification:** On EGP 1,000, 0.60% is EGP 6.00 (600 piastres), and 0.40% is EGP 4.00 (400 piastres). The illustrative 60-piastre / 40-piastre split in the request would total EGP 1.00 and corresponds to 0.06% / 0.04%, not 0.60% / 0.40%. The documented rate percentages and EGP 6 / EGP 4 values are used as the internally consistent interpretation; confirm this before any payout implementation.

## Owner confirmation — 2026-10-19

The owner confirms that the 60/40-piastre wording was an unintended typo; the authoritative intended rates are 0.60% and 0.40% respectively. For EGP 1,000 this is EGP 6.00 (600 piastres) for SWENETR and EGP 4.00 (400 piastres) for the aggregate referral pool. Do not treat the piastre wording as a rate change.


### 2026-10-19 — Owner confirmed geometric referral allocation

- Confirmed direction: each later eligible generation receives twice the prior generation. For `N` eligible generations on a finite transaction chain, normalize weights `1:2:4:...:2^(N-1)` over the 0.40% aggregate referral pool.
- For EGP 1,000 with three eligible generations: 57 piastres / 114 piastres / 228 piastres; the 1-piastre remainder is explicitly recorded due to round-down. The prior 20/10/5 example is superseded.
- The tree may be unlimited in depth across the network; each sale's actual eligible attribution chain is finite and independently normalized. Exact arithmetic, deep-chain overflow protection, reversals and idempotency are required.
- This is a documented product rule, not an implemented payout engine. No runtime code, production database, deployment or real-money payout was changed.

## 2026-10-19 — Signup referral is optional

Owner-approved requirement: users may register directly without a referral link, or choose to register through a valid referral link. Neither path is mandatory. The invitee independently chooses customer/merchant/supplier role, and both paths keep the same security, privacy and Terms requirements. Direct signup creates no referral attribution; referral signup does not create rewards from registration alone. Invalid referral links should not block direct signup where safe. Documentation updated in `docs/architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md` and `docs/SWENETR-MASTER-PLAN.md`. **Status: documented only; runtime implementation and production verification remain outstanding.**

### 2026-10-19 — Referral dashboard privacy and account separation approved

- Approved: workspace/team membership and referral attribution are separate relationships with separate permissions.
- The referrer may see a masked name derived from the existing name (example: `ا**دم***د`); do not persist a duplicate nickname or extra account code just for this display.
- Masking is not encryption or guaranteed anonymization. Do not expose unmasked names, contact details, internal IDs, referred-user orders/products/sales values, or the monetary commission from each individual referred user.
- Enforce server-side authorization and response minimization. A referral rate must not be shown as fixed if the approved formula makes it variable.
- Detailed requirements and acceptance tests: `docs/architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md`.
- Documentation only; no runtime code, schema/migrations, production data, deployment, or payouts changed. Not yet implemented or production-verified.


## 2026-10-19 — Owner-approved “فائض ميزانية” restricted surplus category

- **Status:** Approved future-stage requirement; documentation only, not implemented or production-verified.
- Purpose: record eligible commission-allocation rounding differences and other approved future surplus amounts for possible future development spending, such as servers and AI-agent/model subscriptions.
- Intended future setup: separate bank account, subject to separate review and implementation; no current bank connection is claimed.
- Application control: credit/additions only. No electronic withdrawal, transfer, disbursement, spending, or reallocation capability; actual disposition is reserved to the owner personally outside application controls.
- Budget treatment: excluded from ordinary operating-budget available-to-spend totals, without waiving legally required accounting, audit, tax, or reconciliation records.
- Each credit must retain source, amount/currency, timestamp, reason, and a reference where available; rounding residuals must not be silently reassigned.
- See [the referral and commission architecture](./architecture/REFERRAL_LINKS_AND_THREE_LEVEL_REWARDS.md) for detailed constraints and acceptance criteria.
- No runtime code, bank integration, schema/migration, production data, deployment, or money movement changed.
