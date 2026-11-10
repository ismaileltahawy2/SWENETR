# PDSE Referral Settlement Worker Fixture Path-Kind Assertion Audit — 2026-11-11

## 1. Finding

A Worker/local-D1 integration assertion in `scripts/test-http-rpc-security.mjs` is inconsistent with the current referral-tree path materializer and the merchant-only referral policy.

At lines 1883–1886, the `registrationOnlySettlementState` query counts a path contribution for beneficiary `rpc-merchant-c` only when:

```sql
path_kind='customer'
```

The assertion then requires that count to equal one.

The production materializer in `src/lib/commerce/referral-tree-path-contributions.ts` declares and emits `pathKind: "merchant"` for merchant registration ancestry contributions. Its path-kind type is the literal `"merchant"`; the inspected implementation has no customer path emitter. The direct SQLite writer test also asserts that the distinct persisted path kind is exactly `merchant`, and verifies customer users are not beneficiaries.

Therefore, for the registration-only merchant ancestry fixture, the queried customer-kind count is expected to be zero under the current implementation. The harness assertion requiring one is stale/incompatible and would fail if this exact branch of the harness executes against the current source.

## 2. Scope and interpretation

This is a deterministic source-to-test expectation mismatch, not evidence that a customer is currently being paid or that the production writer emits customer ancestry. The production snapshot builder rejects non-empty customer registration ancestry, and the path materializer emits merchant-kind contributions only.

The mismatch is a plausible contributor to a failing Worker/RPC verification job, but the available CircleCI status response exposes only `failure`, not the failed step or log. **The root cause of PR #72's CircleCI failure is not established by this audit.** Do not report this mismatch as the proven CI failure cause.

## 3. Narrow correction proposal

On the financial feature branch, after checking its current head and obtaining the appropriate review, correct the Worker fixture's path-kind predicate from `customer` to `merchant` while preserving the beneficiary identity, amount, settlement status, zero-Transaction-Referral expectation and Budget Surplus checks.

Do not weaken the customer-exclusion assertions elsewhere. Do not change production path-kind semantics, referral eligibility, beneficiary selection, reward amounts, migration constraints or financial policy to satisfy this stale fixture assertion.

Then run the focused Worker/RPC integration test in its disposable local-D1 configuration and obtain exact-head CI evidence. If the test still fails, inspect the actual failed step rather than assuming this mismatch explains it.

## 4. Evidence inspected

- `scripts/test-http-rpc-security.mjs`: registration-only settlement assertion around lines 1883–1886.
- `src/lib/commerce/referral-tree-path-contributions.ts`: path-kind type and emitted contribution use `merchant`.
- `src/lib/commerce/referral-settlement-snapshot.ts`: customer registration ancestry is rejected; merchant ancestry is the persisted path cohort.
- `tests/referral-settlement-writer-sqlite.test.ts`: populated merchant-ancestry fixture expects only `path_kind='merchant'` and no customer beneficiaries.
- PR #72 head inspected: `ecf899708af53f78ceb8d01b1d982aa6977102fe`.

## 5. Evidence boundary and disposition

Static source and test-harness inspection only. No tests were executed in this audit. No financial feature-branch source, test, migration, schema, policy, ledger, reserve, entitlement, payout, UI or production data was changed. No CI rerun, merge or deployment was initiated.

**Disposition:** record as a concrete Worker/RPC test-fixture defect candidate; correct only in the financial feature branch after head/review checks. Keep the production implementation unchanged.
