# Legacy TAHAWY Partial-Compensation Bridge — Prototype Review

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed branch head before this note: `ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e`  
Status: test-only bridge review; no production contract approved

## Existing test evidence found

The branch already contains `tests/tahawy-partial-compensation-legacy-bridge.test.ts`. It loads the real migrations 0072, 0079 and 0157 into an in-memory Bun SQLite database, then installs a test-local bridge prototype. The suite contains coverage for:

- Legacy exact-full reversal remains valid and partial legacy reversal remains rejected.
- Partial compensation below the claim amount keeps terminal source transition blocked; exact cumulative completion permits the Referral Tree transition.
- Over-compensation is rejected by direct SQL.
- Legacy full reversal and partial compensation are mutually exclusive in either insertion order.
- Association TAHAWY cannot transition alone even after exact TAHAWY claim compensation, preserving the 0157 paired-projection gate.
- Exact decimal-string accumulation beyond JavaScript safe integer limits.
- Same-key exact replay, key scoping by claim, transaction rollback, canonical amount representation, source-family/beneficiary/amount/currency matching, Association pool lineage, and append-only facts.

The prototype intentionally drops and replaces the two 0079 triggers **inside the test database only** so it can model a future full-compensation bridge. It does not alter checked-in production migrations 0072/0079/0157. The current CircleCI exact-head result for `ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e` is success; this is configured CI evidence, not a production release gate approval.

## Critical limitations exposed by the fixture

1. The underlying Referral Tree and Association source rows do not persist an authoritative source-time `source_minor_digits` plus immutable currency-definition release. The test helper accepts `sourceMinorDigits` when creating a legacy claim; that is a claim fixture input, not source-derived provenance. The bridge's source-match predicates compare the available source amount/currency/beneficiary facts but cannot prove that the claim's exponent came from the source record or a versioned registry.
2. No immutable currency-definition release ID exists in the prototype partial-compensation row or the underlying source-family facts. The test therefore cannot establish precision-context identity across a historical source and a later reversal.
3. The prototype is a direct-SQL trigger model. It does not establish authenticated actor identity, merchant role, source ownership, privileged write boundaries, or authorization against a malicious direct-SQL caller.
4. The prototype is claim-scoped and TAHAWY-specific. It is not a general reversal design for commission reserves, Transaction Referral, or component accruals.
5. The Association test correctly keeps 0157 fail-closed. A paired minor-unit/TAHAWY writer and atomic source transition do not exist.
6. The test has no Worker/D1 production writer, API exact-result replay contract, post-commit lost-ack path for partial compensation, hosted Cloudflare D1 concurrency evidence, or production migration.

## Design conclusion

The prototype demonstrates that a test-local exact-full bridge can preserve the 0072 legacy path while modeling partial TAHAWY accumulation and a fail-closed terminal transition. It does **not** close the production blockers. In particular, source precision provenance cannot be retrofitted by accepting an exponent on the claim or reversal request. New source creation must first persist a trusted currency code + minor digits + immutable registry release tuple, and the bridge must fail closed for legacy sources lacking that evidence.

Keep Referral Tree as the only candidate for a future source-specific bridge, and only after source provenance, actor/ownership enforcement, and 0072/0079 compatibility are designed together. Keep Association, Transaction Referral, and commission component accruals excluded from any generic writer. Do not remove or weaken 0157 or any terminal-state guard.

## Non-actions

No production migration/table/writer/endpoint was added. No existing migration was edited. No source status, claim, reserve, settlement, payout, or balance changed. No registry release was provisioned or activated. No deployment, merge, or money movement occurred.


## API claim idempotency cross-check — 2026-11-09

Static inspection of `recordMyTahawyAggregationChoice` in `src/lib/api/commerce.functions.ts` confirms a separate application-level claim replay contract:

- It reads an existing row by the globally unique `idempotency_key` before loading the source. An existing row is treated as an exact replay only when authenticated account, route choice, source family, and source entitlement ID all match; otherwise the key is rejected as belonging to a different request.
- For a new request, beneficiary, source amount, currency, status, order status, and Association paired minor-unit source are loaded server-side. Precision digits are still resolved at request time by `getCurrencyMinorDigits(source.currency)`, not from immutable source-time provenance.
- After an insert exception, the handler performs a read-after-conflict lookup by the same idempotency key and returns repeated success only for the same authenticated account and request identity. A source-claim uniqueness race under a different key returns a safe failure; it does not silently become a successful replay.
- Because amount/currency/digits are not client-supplied, the handler's request identity comparison does not compare those fields against a caller payload; the stored row is returned as the canonical result. This is not evidence for a future partial-compensation API, whose contract must include immutable source identity, exact amount payload, actor/source-owner authorization, and read-after-conflict semantics.

**Disposition:** this cross-check narrows the existing claim API's replay behavior only. It does not create or authorize a partial-reversal endpoint/writer, does not solve source-time precision provenance, and does not establish hosted D1 lost-ack recovery or concurrency for partial compensation. Static inspection only; no test command executed and no runtime/schema/financial state changed.
