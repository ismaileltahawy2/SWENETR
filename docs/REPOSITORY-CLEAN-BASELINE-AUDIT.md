# SWENETR Repository Clean-Baseline Audit

Status: Initial inventory started; not a completed code audit.
Audit branch: `chore/clean-baseline-audit`
Baseline: `main` at audit start.
Date: 2026-10-22

## Rules
- Preserve the existing repository and production data; do not delete files based only on names or apparent age.
- Do not merge, deploy, apply migrations to production, or expose secrets during cleanup.
- Treat a check as passed only when its actual command completed successfully and the result is recorded.
- Keep changes small, reviewable, and accompanied by regression tests where feasible.
- Separate source migration gaps from defects in code that is already present.

## Confirmed initial findings
1. The root README states that migration of the full application source from Higgsfield is incomplete and that the repository should not be treated as deployable until source, configuration, and platform bindings are migrated and tested.
2. The repository uses Bun workspaces and references local packages under `packages/*`, including `@higgsfield/app-landing`, `@higgsfield/fnf`, `@higgsfield/fnf-react`, and `@higgsfield/quanta`. Their presence and clean installation/build need verification.
3. `.github/workflows/verify.yml` runs frozen Bun install, UI/adaptation checks, typecheck, tests, and build. A workflow file alone is not proof those commands passed.
4. The current review branch `fix/fulfillment-ledger-invariant` is heavily diverged from `main` (GitHub compare reported 207 commits ahead and 15 behind at audit time). Do not merge it wholesale without a commit/file-level reconciliation.
5. The review branch contains duplicate CircleCI configuration paths (`.circleci/config.yml` and `circleci/config.yml`). The native CircleCI attempt previously reported that the expected config was not found; determine the provider's expected path before retaining either config.
6. The review branch contains commerce-related migration, commission allocation, canonical-product identity, and test additions not present on `main` at audit time. These must be reviewed and reconciled intentionally, not copied or discarded blindly.
7. `migrations/0002_commerce_core.sql` includes demo seed products. Verify seed-data policy and ensure demo inventory cannot be mistaken for real merchant inventory.

## Cleanup and verification checklist
- [ ] Inventory all tracked files and classify: application source, generated/build output, dependencies, platform config, migrations, tests, docs, assets, secrets-risk.
- [ ] Compare `main`, active PR branches, and deployment source; identify the canonical application source.
- [ ] Check for accidentally tracked credentials, environment files, customer/merchant data, and build artifacts without printing any secret values.
- [ ] Review package manifests, Bun lockfile/workspaces, scripts, TypeScript/Vite configuration, and platform bindings for consistency.
- [ ] Review migrations in order, foreign keys, indexes, triggers, repeatability, and compatibility with existing data.
- [ ] Review authentication/session handling, authorization, validation, rate limits, and privacy boundaries.
- [ ] Review product ownership, stock/order concurrency, order-state transitions, cancellation, commission allocation, and ledger/payout invariants.
- [ ] Identify duplicate/unused code only with evidence; remove in small commits after checking references.
- [ ] Add or repair regression tests for every confirmed defect.
- [ ] Run install, static checks, tests, and production build in a working environment; record blocked checks separately from failures.
- [ ] Produce a final cleanup summary with files changed/removed, rationale, risks, and exact test results.

## Additional source-level findings (review required)
8. Root `package.json` still identifies the package as `tanstack_start_ts`, not `swenetr`. This is a low-risk cleanup candidate, but package/workspace naming should be changed consistently rather than as an isolated cosmetic edit.
9. The checked-in adaptation checker requires `src/lib/api/commerce.functions.ts` and other application routes, but the README says the source migration is incomplete. A passing string-based checker would only prove its expected markers exist, not that the app works end-to-end.
10. The current main-branch authentication code uses PBKDF2-HMAC-SHA256 with 100,000 iterations and a random 16-byte salt; it does not use plain SHA-256 for password storage. This is better than a fast hash, but iteration cost should be re-evaluated against current security guidance and platform latency before launch.
11. The session cookie is configured with `HttpOnly; Secure; SameSite=Lax` and a 30-day lifetime. Review session rotation, logout/revocation behavior, expiration enforcement, and CSRF assumptions before production.
12. Rate limiting is stored in the database and the current helper prunes stale rows on requests. Verify concurrency and write amplification under load; consider periodic cleanup or a bounded strategy if needed.
13. The main branch's commerce schema seeds three example products. This must be explicitly documented as demo data and excluded from any production initialization path unless intentionally required.
14. The main branch contains `.github/workflows/verify.yml`, but the current workflow triggers on pushes to `main` and manual dispatch only (no pull-request trigger). Consider a PR verification trigger when Actions quota permits, so proposed cleanup is checked before merge.

## Not yet verified
No claim is made here that the full repository has been scanned, that the application builds, that tests pass, or that production deployment is ready.

## Migration-chain review (review branch only; not applied)
15. The review branch's test suite expects this ordered chain: `0001_init.sql`, `0002_commerce_core.sql`, `0003_rate_limits.sql`, `0004_storefront_taxonomy_feedback.sql`, `0005_merchant_association_pool.sql`, and `0006_fulfillment_ledger_invariant.sql`. Initial fetches using guessed filenames `0001_initial.sql`, `0003_commerce_indexes.sql`, and `0004_commerce_security.sql` returned 404; these were incorrect path guesses, not proof the migrations are missing.
16. `0001_init.sql` on the review branch is a placeholder/comment file; the actual commerce schema is created in `0002_commerce_core.sql`. The migration comments say the platform applies migrations on deploy when `app.manifest.json` enables the database and warn preview and production share one D1 database. Verify this platform behavior and target database before any migration operation.
17. `0004_storefront_taxonomy_feedback.sql` adds `products.deleted_at` and `public_messages`; `0005_merchant_association_pool.sql` then adds canonical product identity, commission allocation, association reward/reserve tables and append-only guards; `0006_fulfillment_ledger_invariant.sql` blocks a new transition to `fulfilled` unless an allocation exists. This ordering is coherent by inspection but has not been executed here.
18. The migration tests import `bun:sqlite` and execute all six migrations in an in-memory SQLite database. They are a useful schema smoke test if run, but they do not prove Cloudflare D1 deployment compatibility, production binding correctness, or the live site's end-to-end flows.
19. The fulfillment trigger checks for the existence of a `commission_allocations` row by `order_id`; the table's unique `order_id` and financial CHECK constraints provide additional protection. The trigger itself does not require the allocation status to be `eligible` or verify the order total/currency against the allocation. Decide and test the intended rule before treating fulfillment as financial settlement; existence of an allocation must not be confused with approval to pay.
20. The commission helper deterministically allocates the 1% fee across 50% project / 40% referral / 10% association, using integer minor units and explicit remainder handling. This split is implemented on the review branch only and remains subject to approval/reconciliation with the canonical business rules and integration tests; no money movement or payout behavior is proven by the pure helper.

## Order and inventory flow review (source inspection only)
21. `placeOrder` uses a conditional stock decrement and only inserts the order if the preceding update changed a row; it then checks whether the order exists before returning success. This is a useful concurrency guard by inspection, but it still needs an executed concurrent-order test against SQLite/D1 semantics before being considered verified.
22. Cancellation updates only orders in `pending` or `accepted`, restores stock only when that state change succeeds, and records an event conditionally. This is designed to prevent repeat cancellation from restoring inventory twice. The migration test contains a corresponding in-memory scenario, but its actual result has not been run in this session.
23. The fulfillment workflow reads the accepted order, calculates commission, and batches ledger allocation, status change, reserves/rewards, and audit event. The code checks the batch result for both allocation and status change. Important edge case to test: if allocation creation succeeds but the following status update reports zero changes without throwing, the code returns an error while the allocation may already exist; a retry may then fail to create the unique allocation and leave the order accepted. Confirm D1 batch atomicity and add a regression test for a forced status-transition failure before relying on this workflow.
24. `updateOrderStatus` exposes only accepted/fulfilled/cancelled, with the expected pending→accepted→fulfilled path enforced in SQL. Cancellation of fulfilled orders is not allowed, which is consistent with preserving financial history; reversals should be represented as explicit compensating records rather than reopening or deleting completed orders.
25. The reviewed commerce implementation is from the highly diverged `fix/fulfillment-ledger-invariant` branch, not `main`. Findings here are branch-specific and are not claims about the currently deployed live website.

## Test-suite consistency review (not executed)
26. `tests/commerce-security.test.ts` on `fix/fulfillment-ledger-invariant` contains an assertion expecting the older fulfillment SQL form: `UPDATE orders ... AND NOT EXISTS (SELECT 1 FROM commission_allocations ...)`. The current handler instead inserts the allocation first and updates the order only when the allocation with the newly generated ID exists. This string-based test appears stale and is expected to fail unless updated to assert the current intended invariant. This is a source comparison finding; no test command was run.
27. The same security test suite relies heavily on exact source substrings. Such checks are useful guardrails for selected patterns, but can fail after harmless refactors and can pass without exercising runtime behavior. Prefer database-level behavior tests for transition rules, duplicate allocation, cancellation idempotency, and rollback/atomicity.
28. `tests/schema.test.ts` imports `calculateCommissionAllocation` but the reviewed excerpt does not show the function used in the displayed tests; inspect the remainder before labeling this as unused. No lint command was run, so no unused-import claim is made.
29. The current `.github/workflows/verify.yml` on `main` triggers on pushes to `main` and manual dispatch, but not on pull requests. This means code changes may not receive this workflow's checks before merge. Consider adding a pull-request trigger once CI quota permits, and verify branch protection separately.
30. The review branch's `0002_commerce_core.sql` inserts three visible demo products at migration time. `placeOrder` explicitly rejects products without a merchant owner, so the examples can be displayed but cannot be purchased through the current order path. Before launch, choose and document whether production should seed demo inventory or start with an empty merchant catalog.

## Follow-up after test assertion correction (2026-10-22)
31. On `fix/fulfillment-ledger-invariant`, corrected the stale assertion in `tests/commerce-security.test.ts` to require the fulfilled transition to find the commission allocation matching the generated `allocationId`. Commit: `a49a50b275baad0d29e023b7f8b862aeb46beaf2`. The file was fetched again afterward; the new assertion is present and the obsolete assertion is absent.
32. This is a test-source correction only. The test suite, typecheck, and build have not been run here; do not interpret the commit as a passing test result.
33. Further review of `tests/schema.test.ts` shows existing database tests already cover duplicate allocation rejection and prevent fulfillment when the supplied allocation ID does not match the allocation created for the order. Avoid duplicating those cases; prioritize runtime coverage for concurrent requests and failure/rollback behavior in the actual server handler.
34. `src/lib/commerce/commission-allocation.ts` uses integer minor units and BigInt for 1% calculation, then largest-remainder allocation to preserve the 50/40/10 total. It explicitly does not perform settlement or decide referral eligibility. Treat the split as code in the review branch, not as a deployed or fully business-approved payout flow.

35. Re-read the complete `updateOrderStatus` fulfillment handler after the assertion correction. It builds one `db.batch(statements)` containing allocation insert, order transition, reserves/rewards, and event, then checks `results[0].meta.changes` and `results[1].meta.changes`. This is still not a verified rollback guarantee: confirm the deployed Cloudflare D1 batch transaction semantics and whether a zero-row second statement aborts or leaves earlier writes committed.
36. Do not “fix” the above by blindly adding compensating writes or weakening the trigger. The safe next step is an isolated regression test that forces a race/state change between the initial read and batch, then checks order status, allocation count, reserve/reward rows, and events together. Run it against the supported D1-compatible environment before treating the flow as launch-ready.
37. Existing migration tests are run against Bun's in-memory SQLite, not the deployed Cloudflare D1 binding. They verify schema-level constraints under SQLite semantics only; D1 behavior, concurrency, auth/session bindings, and live storefront integration remain unverified.

38. Inspected the dedicated `tests/commission-allocation.test.ts` on `fix/fulfillment-ledger-invariant`. It already covers the approved 1% example, half-up rounding, integer conservation over 0–100,000 minor units, largest safe input, invalid inputs, duplicate/seller exclusion in association candidates, zero eligible merchants, fractional remainder retention, and pool conservation. Do not add duplicate unit tests for these cases without identifying a new uncovered invariant.
39. The highest-value next coverage remains integration/transaction behavior for `updateOrderStatus`, not another pure commission-helper test. Existing helper tests are comprehensive by inspection, but still have not been executed in this session.
