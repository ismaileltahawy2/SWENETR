# PDSE Referral Settlement Worker Fixture / Policy Parity Audit — 2026-11-11

## 1. Finding

The Worker/local-D1 integration harness in `scripts/test-http-rpc-security.mjs` contains stale positive expectations that conflict with the current merchant-only referral attribution and terminal-executor exclusion rules. This is broader than a single path-kind typo.

### A. Customer ancestry is expected to create a merchant reward

In the combined-attribution fixture around lines 1587–1589, the harness sets the order's `customer_user_id` to `rpc-customer-b` and inserts a referral edge from merchant `rpc-merchant-d` to that customer. The subsequent settlement assertion around line 1608 expects a held Referral Tree reward for `rpc-merchant-d` and a path contribution with `path_kind='customer'`.

The current resolver explicitly does not load customer ancestry (see `src/lib/commerce/referral-settlement-attribution.ts`, around lines 194–202 and 275–276). It resolves ancestry only for the verified merchant cohort; it checks every ancestry beneficiary has role `merchant`. The snapshot builder rejects non-empty customer registration ancestry. The current path materializer emits `pathKind: "merchant"` only. Therefore this customer-linked edge must not create a reward for merchant D under the approved customer-exclusion policy.

### B. The combined route assertion rewards the terminal receiver

The same combined-attribution assertion expects three Transaction Referral beneficiaries:
- A → B;
- B → C;
- C → NULL.

Its route-role count expects C as a beneficiary with a `receiver` role. The fixture's role pattern is A=source, B=receiver+source, C=receiver, so C is the terminal receiver of the final hop, not a source merchant that referred the sale onward.

The current attribution resolver builds `eligibleMerchantIds` from distinct `originalMerchantId` values only, explicitly excluding the terminal receiving/executing merchant. `transaction-referral-target.ts` preserves a NULL target for a terminal beneficiary only when that merchant was an eligible source on an earlier hop; it does not make a receiver-only terminal merchant eligible. The plan distributes the horizontal pool only across `verifiedEligibleMerchantIds`. Accordingly, for this two-hop A→B→C fixture, C must not receive a Transaction Referral reward or beneficiary route-role rows. The source merchants A and B remain the eligible cohort.

### C. Two additional assertions retain the obsolete customer path kind

- The combined-attribution state query around line 1608 filters the merchant-D path contribution by `path_kind='customer'`.
- The registration-only state query around lines 1883–1886 filters the merchant-C path contribution by `path_kind='customer'` and requires one such row.

The current path materializer's type and emitted value are both `merchant`; the direct SQLite writer test asserts only `path_kind='merchant'`. These predicates are incompatible with the current persisted path contract. In the registration-only fixture, the underlying ancestry source must also be checked: if it is customer-derived, it must not create a merchant entitlement merely to satisfy the assertion.

## 2. Why this matters

The harness appears to retain expectations from an earlier referral model:
- customer registration ancestry could produce merchant-side vertical rewards;
- the terminal receiving merchant could be included as a horizontal beneficiary;
- path evidence could be labelled `customer`.

Those expectations are not the current approved policy or source implementation. Reintroducing them in production to satisfy the harness would regress customer exclusion and terminal-executor exclusion.

The correct direction is to update the fixture and assertions to the current policy, not relax production guards.

## 3. Narrow correction proposal for the financial branch

After checking PR #72's current head and obtaining the appropriate review, make a test-only correction in the financial feature branch:

1. Keep the customer-to-merchant referral edge as a negative/exclusion fixture if useful, but assert that it creates **no** Tree reward and **no** customer-kind path contribution for merchant D.
2. For the combined two-hop A→B→C route, assert only the eligible source merchants A and B as Transaction Referral beneficiaries. Assert that C is preserved as the terminal receiver in route evidence but has no beneficiary reward and no beneficiary-role rows.
3. Assert exact A/B reward amounts from the current equal-distribution helper, and reconcile any indivisible remainder to the existing approved referral surplus reason. Do not hardcode amounts without following the helper's remainder rule.
4. Assert the Tree share from customer-only ancestry remains unassigned to beneficiaries and is classified to the existing no-attribution Budget Surplus disposition.
5. Replace the stale `path_kind='customer'` predicates only where the fixture is intentionally exercising verified merchant registration ancestry; those positive path assertions must use `merchant`.
6. Keep the direct SQLite customer-exclusion test and all production customer-role guards intact.

Do not change the writer, eligibility rules, route cohort, migration constraints, commission shares or owner policy to make the obsolete assertions pass.

## 4. CI interpretation

PR #72's exact-head CircleCI status is `failure`, but the available status response contains no failed-step log. These source/test contradictions are deterministic and are plausible contributors to a Worker/RPC integration failure. They are **not proven to be the actual CircleCI failure cause**. Inspect the failed job step/log when available; do not state causation from status alone.

## 5. Evidence inspected

- `scripts/test-http-rpc-security.mjs`: combined-attribution fixture and state assertion around lines 1575–1615; registration-only assertion around lines 1883–1886.
- `src/lib/commerce/referral-settlement-attribution.ts`: merchant-cohort resolution, explicit customer-ancestry exclusion, source-only horizontal beneficiary cohort.
- `src/lib/commerce/referral-settlement-snapshot.ts`: merchant ancestry coverage and customer ancestry rejection.
- `src/lib/commerce/referral-tree-path-contributions.ts`: path-kind literal and emitted value `merchant`.
- `src/lib/commerce/referral-settlement-plan.ts`: vertical distribution only across active merchant ancestries and horizontal distribution only across verified eligible merchants.
- `src/lib/commerce/transaction-referral-target.ts`: terminal receiver target semantics and role evidence.
- `tests/referral-settlement-writer-sqlite.test.ts`: populated merchant path kind and customer beneficiary exclusion.
- PR #72 head inspected: `ecf899708af53f78ceb8d01b1d982aa6977102fe`.

## 6. Evidence boundary and disposition

Static source and harness inspection only. No tests were executed. No financial-branch source, test, migration, schema, policy, ledger, reserve, entitlement, payout, UI or production data was changed. No CI rerun, merge or deployment was initiated.

**Disposition:** concrete Worker/RPC fixture-policy parity defect candidate, with at least two stale customer-path predicates, one customer-derived vertical entitlement expectation, and one terminal-receiver horizontal entitlement expectation. Correct the test fixture/assertions on the financial branch after head/review checks; keep production behavior unchanged.

### Focused test-suite corroboration

The stale Worker expectations are contradicted by existing focused tests on the same PR #72 head:

- `tests/referral-settlement-attribution.test.ts` explicitly tests that customer registration ancestry is ignored and rejects a horizontal beneficiary cohort that includes the terminal executor.
- `tests/referral-settlement-plan.test.ts` asserts that customer ancestry cannot create a customer path and that every persisted vertical path contribution is merchant-kind.
- `tests/transaction-referral-route-roles.test.ts` is explicit that A and B receive reward-role evidence while C is retained only as terminal route evidence; its expected role rows are A/source, B/receiver, B/source, with no C beneficiary row.
- `tests/referral-settlement-attribution-sqlite.test.ts` verifies that a transaction-referral reward for terminal merchant C is absent and that route roles remain attached to eligible beneficiaries.

This cross-check makes the integration-harness expectations internally inconsistent with the focused tests and current source contract. It still does not prove which step caused the observed CircleCI failure because the failed-step output has not been obtained.

### CI execution relevance

The PR #72 `.circleci/config.yml` branch case includes `feat/partial-reversal-on-referral-settlement-stack-20261104` and invokes, in order, `bun run build:cloudflare`, `bun run check:server-transport` and `bun run test:http-rpc-security`. Thus the stale assertions are in a harness selected by the branch's configured verification job. This establishes that the harness is in the configured CI path; it does **not** identify the failed CircleCI step.

The PDSE documentation branch is not in that Worker/RPC branch case. Its own green/pending `ci/circleci: verify` status cannot be used as evidence that the financial branch's Worker/RPC harness passed.

### Migration-level guard corroboration

The migration chain independently encodes the same boundary:
- `migrations/0153_customer_referral_entitlement_exclusion.sql` rejects customer beneficiaries and rejects any new Tree path contribution whose kind is not `merchant`.
- `migrations/0155_transaction_referral_excludes_terminal_executor.sql` requires the snapshot's horizontal beneficiary cohort to equal distinct route source/original merchants and excludes receiver-only terminal merchants.

These guards reinforce that changing production semantics to satisfy the stale Worker assertions would conflict with the current migration contract as well as the resolver, planner and focused tests.

### Exact two-hop fixture arithmetic

The current helper `distributeTransactionReferralPool` floors the equal share and retains indivisible units as undistributed surplus; it does not distribute the remainder to the first beneficiary. For the combined fixture's 5-minor-unit horizontal pool and the only two eligible sources A and B, the current expected result is therefore A=2, B=2, and transaction-referral remainder=1. C receives zero. The route-role evidence has three rows: A/source on hop 1, B/receiver on hop 1, and B/source on hop 2.

Because the combined fixture's only vertical attribution edge points to the order's customer account, the merchant-only vertical cohort is empty: merchant D receives zero Tree reward/path rows, and the 5-unit vertical pool is classified as `no_referral_attribution` Budget Surplus. The two distinct surplus reasons are therefore the 5-unit vertical no-attribution amount and the 1-unit horizontal remainder. This is derived from the current source helper/planner and fixture route shape; it has not been runtime-tested in this audit.

### Registration-only fixture source is confirmed customer ancestry

The harness setup around line 1760 explicitly sets `rpc-order-fulfill.customer_user_id='rpc-customer-a'` and inserts `rpc-merchant-c → rpc-customer-a` as the registration referral edge. The assertion around line 1884 then expects merchant C to receive a 5-unit Tree reward and a `customer` path.

This is not an ambiguous merchant-registration ancestry fixture: its child is explicitly a customer account. With no stockout route on this order, the current resolver loads only the fulfilled seller merchant's ancestry; it does not load the order customer's ancestry or unrelated merchant C's edge. The correct current-policy result is no merchant-C Tree reward/path and the 5-unit vertical share in `no_referral_attribution` Budget Surplus. This mirrors the focused customer-ancestry exclusion tests.
