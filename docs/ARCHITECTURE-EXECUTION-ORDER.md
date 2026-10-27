# SWENETR — Ordered Architecture Execution Plan

**Plan date:** 2026-10-27  
**Repository:** `ismaileltahawy2/SWENETR`  
**Working branch:** `fix/commission-reserve-terminal-states`  
**Purpose:** One sequential implementation queue. New owner decisions are recorded here first, then placed at the correct dependency level; they do not automatically interrupt the active task.

## Non-negotiable project guardrails

- Do not publish, deploy, expose a public production URL, or enable public access before the build and design are complete and the owner explicitly authorizes release.
- Do not merge draft integration branches or treat code presence as verified behavior.
- Prefer free/local tools and zero cash spend until a paid dependency is unavoidable and explicitly approved.
- Preserve the founding milestone **2026-10-01 — “ولادة الفكرة واختيار الاسم”**.
- Preserve the merchant-listed product price. The platform commission is calculated separately as 1% of gross sale value and is not a merchant price uplift.
- Commission allocation policy: 50% project share, 20% registration-code referral, 20% transaction/sale referral, 10% Merchant Association. Apply the saved order-level commission snapshot and approved policy version; do not revive superseded 50/40/10 implementations.
- Keep the project/owner entitlement outside TAHAWY and SWENETR currency restrictions; the owner/developer needs an explicit control to reallocate it.
- TAHAWY, SWENETR units, live-currency wallets, and Budget Surplus remain separate accounting concepts and ledgers. No SWENETR buying/selling; issuance/mining stays deferred pending a lawful reviewed method.
- Stockout matching must be exact against trusted, pre-recorded product specifications. A similarity score or guessed match is insufficient.
- A green CI run validates only the commands that actually ran. It does not prove D1 concurrency, authenticated end-to-end behavior, legal readiness, or production readiness.

## Sequential execution queue

### Phase 0 — Baseline and scope reconciliation
**Status: IN PROGRESS — required before reliable whole-project percentages.**

1. Inventory active branches, draft PRs, migration files, test files, CI configuration, and owner-approved decisions.
2. Identify duplicate/conflicting implementations and migration-number collisions before integration.
3. Build an atomic deliverable register. Each item must link to source, test, CI, review, or runtime evidence.
4. Mark each deliverable as NOT STARTED / IN PROGRESS / CODED / TESTED / PRODUCTION VERIFIED / BLOCKED. Do not estimate an overall percentage until this inventory is reconciled.

**Exit gate:** one ordered backlog with dependencies and evidence links; no speculative completion percentages.

### Phase 1 — CI and repository safety
1. Keep frozen-lockfile installation, UI checks, adaptation checks, typecheck, test suite, and build in the validation path.
2. Inspect the latest failure or success at the exact commit; distinguish CircleCI from GitHub Actions results.
3. Do not enable deploy steps, production credentials, or database writes in validation jobs.

**Exit gate:** repeatable green CI for the selected integration commit, with the actual commands and limitations documented.

### Phase 2 — Schema and migration integrity
1. Reconcile the full migration chain, duplicate migration numbers, foreign keys, constraints, triggers, and indexes.
2. Preserve product ownership/history and immutable order snapshots without preventing legitimate validation paths.
3. Verify commission basis, merchant-listed sale total, order totals, and policy snapshots with explicit integer-safe arithmetic.
4. Review all migrations against existing draft branches before applying any migration to a shared database.

**Exit gate:** clean ordered migration chain and SQLite regression coverage; D1-specific semantics remain explicitly unverified until tested in a permitted D1-compatible environment.

### Phase 3 — Order and inventory state machine
1. Verify stale-product guards and atomic stock reservation with order creation.
2. Verify allowed order transitions and terminal states.
3. Verify cancellation restores reserved stock once, emits one event, and rejects unauthorized merchant actions.
4. Verify batch failure/rollback behavior and idempotency under repeated requests.

**Exit gate:** tests cover positive and negative paths, terminal-state replay, and inventory invariants; D1 concurrency is a separate gate.

### Phase 4 — Commission facts, reserves, and ledgers
1. Keep merchant-listed price unchanged; calculate 1% from gross sale value using the approved rounding policy and safe integer bounds.
2. Persist immutable per-order commission amount, basis, rate, currency, and policy version before allocation.
3. Enforce lifecycle eligibility: pending → eligible only on confirmed fulfillment; cancellation/invalid terminal states cannot allocate.
4. Reconcile the approved 50/20/20/10 allocation and referral eligibility before any ledger postings.
5. Keep direct sale, registration referral, sale referral, Association, TAHAWY→SWENETR, and Budget Surplus in isolated auditable ledgers.
6. Make reserve, re-audit, replay/idempotency, reversal, and reconciliation behavior explicit. Settlement and payouts stay disabled pending separate approval.

**Exit gate:** focused tests for every allocation invariant and terminal state, plus audit evidence; no funds movement or settlement.

### Phase 5 — Stockout routing and exact-product eligibility
1. Enforce trusted canonical identity and exact equality of the complete recorded specification set.
2. Permit at most three system-controlled reroutes; the original merchant cannot cancel or alter a system-created route.
3. Require three confirmed completed sales of the exact same product/specifications for referral/Association eligibility, with the original seller excluded from Association rewards.
4. Persist route events and enforce limits server-side, not only in pure helper functions.
5. Verify restock notifications, reroute notifications, and hiding/removal after the third reroute.
6. Ensure stockout routing never independently creates Association rewards.

**Exit gate:** migration, SQL/runtime, and service-level tests prove route counts, authorization, notifications, hiding, and eligibility. Helper-only tests are insufficient.

### Phase 6 — Owner/developer controls and accounting views
1. Build protected owner-only controls and auditable policy changes.
2. Keep Budget Surplus visibility owner/admin-only.
3. Provide separate ledgers and reconciliation views; preserve the owner/project-share exception from TAHAWY/SWENETR restrictions.
4. Add inactivity archive/closure and later deletion/transfer policies only after legal and data-retention review.

**Exit gate:** authorization tests, audit trail tests, and independent ledger reconciliation.

### Phase 7 — Merchant/customer experience
1. Finish core flows before expanding breadth: product entry, store, order tracking, merchant dashboard, and account roles.
2. Verify Arabic/English translations, RTL, accessibility, responsive mobile/desktop behavior, and the approved black/gold brand system.
3. Add POS, QR/barcode, external channel connectors, and supplier expansion only after the unified product/order source of truth is stable.

**Exit gate:** UI contract checks and authenticated end-to-end acceptance for each supported core flow.

### Phase 8 — Legal, security, and release gate
1. Review terms, privacy, commission/referral contracts, money handling, tax/accounting, data retention, and any currency/mining concept with qualified reviewers.
2. Verify rate limits, trusted IP handling, authentication/session security, access control, and recovery paths.
3. Run permitted D1/Worker integration and authenticated end-to-end tests.
4. Confirm design and build completion, document remaining limitations, and request explicit owner release authorization.

**Exit gate:** no public release or production access until all required gates are evidenced and the owner explicitly authorizes it.

## Current checkpoint — 2026-10-27

- Latest ancestry regression commit: `fd39f135158141403a94fb8a39b699c27abc8784`; its status changed from previously observed success to **failure** on later refresh (#2170). Do not treat it as currently green.
- Referral ancestry regression coverage now includes missing result arrays, query exceptions, child mismatch, null/incomplete rows, blank/padded identifiers, invalid status/rule facts, cycles, duplicate rows, and the depth cap.
- Referral reserve migration test commit `6820acaf7b6614b3d5f4a976146ed66368f43829` also changed from previously observed success to **failure** on later refresh (#2168). It checks expected tables, reserve view, settlement/reward/surplus guard presence, and append-only trigger presence, but must be treated as unverified until a fresh successful status is confirmed.
- Historical isolated migration-test commit `259bbc3d55a288f20e4d5ddc89da53dce06da009` has conflicting status history (latest refresh showed failure #2162). CircleCI details are inaccessible (`login_required`), so its isolated failure cause remains unknown; do not treat that commit as clean.
- CircleCI job details are currently inaccessible (`login_required`), so the cause of these status changes is unknown. These tests are not confirmed green at the latest refresh. They target loader behavior and migration objects, not end-to-end settlement or payouts. Settlement writers and payouts remain disabled pending verified integration and owner-approved transaction-referral attribution policy.
- Whole-project and per-workstream completion percentages remain **Baseline pending audit** until Phase 0's deliverable register is reconciled.

## Change intake rule

Every new owner request must be recorded with its date, decision, affected subsystem, dependency phase, acceptance criteria, and tests/evidence required. Add it to the correct phase; if it changes an approved invariant, record what it supersedes. Continue the active phase unless the request is a security blocker or the owner explicitly reprioritizes the queue.
