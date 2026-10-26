# SWENETR — Fractional Commission Ledger Design

**Status:** OWNER-APPROVED ACCOUNTING DESIGN PRINCIPLE; IMPLEMENTATION AND TECHNICAL VALIDATION PENDING  
**Prepared:** 2026-10-21  
**Scope:** Proposed sub-piastre accounting precision and beneficiary balance carry-forward. This document does not authorize production settlement, a schema migration, or payouts.

## 1. Current baseline

The existing commission and reward implementation records integer minor currency units (for EGP, piastres). The existing rule remains the active implementation until a separately reviewed, owner-approved migration changes it. Existing financial rows must never be reinterpreted using a new scale.

**Owner approval (2026-10-21):** establish a Bitcoin-inspired precision design using 100,000,000 internal units per currency minor unit (for example, per Egyptian piastre, US cent, or euro cent), for EGP, USD, EUR and any other currency SWENETR may support globally. Accumulate each beneficiary's fractional entitlement over time and carry balances forward until payout eligibility. This is an approved design principle, not authorization to migrate production data, initiate payouts, or assume that every currency has the same number of minor-unit decimal places.

## 2. Proposed representation

- Currency amounts in the new precision-aware ledger are non-negative or signed **integer internal units**, never JavaScript floating-point amounts.
- Approved target scale: 1 currency minor unit = 100,000,000 internal units. For currencies with 2 minor-unit decimal places, 1 major unit = 10,000,000,000 internal units. Currency metadata must explicitly define each currency's minor-unit exponent; never assume all currencies use 2 decimal places or that every currency has a minor unit.
- Every ledger amount must be interpretable with an explicit currency and scale/rule version. Do not silently mix `amount_minor` and `amount_units`.
- Keep the original order gross/price snapshot and legacy minor-unit facts intact. Any conversion into the new scale must be explicit, deterministic, and lossless for old whole-piastre values.
- Use `BigInt` for intermediate products and division, and range-check before persisting to D1 integer columns.

## 3. Commission and dual attribution

- The 1% commission and 50% project / 40% referral / 10% Merchant Association split remain the current approved commercial policy.
- Under the separately documented dual-attribution rule, when both mechanisms qualify for the same transaction, split the **40% referral bucket** equally: 20% of the platform commission to the generation-tree mechanism and 20% to the original merchant's reroute/referral mechanism.
- With the approved target scale of 100,000,000 units per minor currency unit, very small fractional allocations such as half a piastre can be represented exactly. This removes the need to assign an odd piastre to one mechanism solely because of minor-unit rounding.
- Eligibility must be verified independently for each mechanism. If only one qualifies, do not apply the dual split by assumption; use an explicitly approved single-mechanism policy or hold the disputed amount pending a decision.
- Preserve conservation: project share + generation-tree share + merchant-reroute share + Association rewards + held amounts + confirmed surplus must reconcile exactly to the platform commission, using the same currency and scale.
- The arithmetic helper alone is not sufficient. Fulfillment must persist distinct attribution facts and ledger entries atomically, with unique idempotency keys and audit evidence.

## 4. Beneficiary balances and monthly processing

Proposed lifecycle, subject to owner confirmation and legal/payment review:

1. Record each earned amount against the individual beneficiary, mechanism, order, rule version, currency and scale.
2. Keep unresolved identity, attribution, refund, fraud or dispute cases in a held state; do not treat them as unearned or as surplus.
3. At monthly close, calculate each beneficiary's available balance independently, including prior carry-forward balances.
4. If the owner confirms a 1 EGP internal minimum threshold, mark a balance eligible for payout only when it meets that threshold and all identity, legal, tax, reversal, reconciliation and payment-provider gates pass.
5. Carry a below-threshold balance forward under the same beneficiary. Never pool unrelated people's fractional balances or round one person's amount into another person's entitlement.
6. Payout is a later, separately authorized operation. This design does not initiate or authorize real payments.

The 1 EGP threshold is only a proposed product rule; payment-provider limits, fees and applicable law may require a different operational minimum.

## 5. Budget surplus boundary

- A beneficiary's small but valid earned balance remains that beneficiary's liability/entitlement and is not budget surplus.
- A balance with unresolved entitlement remains held for review.
- Only an amount confirmed not to be owed to any party may enter the budget-surplus ledger, with source, reason, currency, scale/rule version, event reference and audit trail.
- The current legacy reason `fractional_minor_unit_remainder` may remain valid for historical allocations. Do not rewrite historical surplus entries. New precision-aware transactions should not use this reason merely because an amount is smaller than one piastre if the new scale can represent it.

## 6. Migration and compatibility requirements

Before coding a production schema migration:

- Add new tables/columns through an additive migration; do not alter the meaning of existing `*_minor` columns or historical rows.
- Define a precision-aware ledger with beneficiary ID, mechanism, order/allocation reference, integer `amount_units`, currency, units-per-major/scale version, status, idempotency key, timestamps and reversal/compensation linkage.
- Add uniqueness constraints for transaction/mechanism/beneficiary/rule combinations and append-only accounting facts. Lifecycle changes should use audited events or explicit compensating entries.
- Decide how the new ledger links to existing commission allocations, reserves, Association rewards and budget-surplus entries; all links must preserve exact reconciliation.
- Version commission, attribution, precision and payout policies independently where needed.
- Test SQLite/D1 behavior, integer bounds, concurrent fulfillment, retries, reversals, monthly close reruns and payout idempotency in an isolated database before considering any production migration.
- Reconcile legacy and new records without double-crediting any entitlement. Do not backfill fractional amounts by guesswork.

## 7. Required acceptance tests

1. For EGP, USD and EUR, each minor unit converts to exactly 100,000,000 internal units; the major-unit conversion follows that currency's explicit metadata (e.g. 1 EGP = 10,000,000,000 units if 1 EGP = 100 piastres).
2. A 101-piastre referral bucket can split into 50.5 piastres per mechanism when both mechanisms qualify, with no residual piastre assigned arbitrarily.
3. If either mechanism is ineligible or unresolved, the dual-attribution path fails closed.
4. Every transaction reconciles exactly across project, referral mechanisms, Association, beneficiary balances, holds and confirmed surplus.
5. Monthly close is repeatable and idempotent; rerunning it does not duplicate balances or payouts.
6. Beneficiary A's fractional balance cannot be merged into beneficiary B's balance.
7. Below-threshold valid balances carry forward and never enter surplus merely for being small.
8. Unknown entitlement stays held; only confirmed unowed amounts flow to surplus.
9. Refunds, cancellations and chargebacks produce exact, idempotent compensating entries.
10. Legacy `amount_minor` records retain their historical scale and interpretation.
11. Large-value arithmetic stays within checked integer bounds; no float arithmetic is used.
12. No payout occurs until the separate identity, policy, reconciliation and authorization gates pass.

## 8. Implementation gate

The owner approved the target precision principle on 2026-10-21. A documentation review of Cloudflare D1's Workers Binding API confirms that D1 supports signed 64-bit SQLite INTEGER values internally, but the binding does not currently support JavaScript BigInt values; JavaScript Number integers are safe only through Number.MAX_SAFE_INTEGER (Cloudflare D1 Workers Binding API: https://developers.cloudflare.com/d1/worker-api/; SQLite 64-bit integer range: https://sqlite.org/c3ref/int64.html). Therefore, do not bind BigInt directly and never convert a large BigInt to Number before checking exact representability. With 10,000,000,000 internal units per major currency unit for currencies with two decimal places, the Number-safe range would cover only about 900,719 major currency units per single amount, so Number-backed INTEGER storage alone is not a sufficient global design. Evaluate canonical decimal-string TEXT storage with strict digit/range validation and app-side BigInt arithmetic, or a separately proven safe representation; do not rely on SQLite numeric coercion/aggregation for values outside exact integer bounds. Before schema changes, test the exact D1 binding and read-back behavior in isolated D1. First implement additive schema and pure integer helpers with boundary tests, then integrate the two attribution ledgers in a separately reviewed change. Preserve legacy minor-unit records without reinterpretation, keep the PR draft/open, and do not deploy or pay.


## 9. Owner-approved reversal policy (2026-10-21)

The owner explicitly approved **partial reversals**: every reversal must be a separately recorded immutable ledger entry linked to the original earning, and the cumulative reversed amount for that earning must never exceed the original amount. Multiple partial reversals may eventually total the original earning exactly. Duplicate retries must be rejected by unique idempotency keys.

This policy does not authorize payouts or production integration. The pure BigInt validator checks the cumulative amount only when the caller supplies the complete earning/reversal history. The additive schema migration rejects an individual reversal larger than its earning, but a transactional D1 writer that serializes cumulative validation and insertion is still required. Do not treat the cumulative ceiling as production-enforced until that writer and isolated D1 concurrency/retry tests exist. Do not use SQLite numeric SUM/CAST or JavaScript Number to aggregate arbitrary-precision `amount_units` TEXT.


## Candidate D1 atomic cumulative-reversal protocol — design only (2026-10-21)

**Status: NOT IMPLEMENTED; requires isolated concurrency proof before use.**

The current CI run `39542770027` passed all workflow checks, including local D1 migrations and HTTP authorization smoke tests. That verifies the present branch state, not cumulative reversal safety.

Cloudflare's D1 Workers Binding documentation states that `batch()` statements execute sequentially and non-concurrently as a SQL transaction, with rollback of the whole batch if a statement fails ([D1 Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/)). D1 also processes an individual database's queries one at a time ([D1 FAQ](https://developers.cloudflare.com/d1/reference/faq/)). These semantics are a promising foundation, but do not make a prior JavaScript read + later write atomic by themselves.

Candidate protocol to validate before coding the production writer:

1. Maintain an indexed guard row per original earning, with canonical decimal-string cumulative reversed units, a monotonically increasing version, and narrowly scoped pending-operation fields. Initialize/reconcile the guard from a verified complete ledger slice; do not infer or silently repair inconsistent historical state.
2. Read the guard version and complete reversal slice from the primary/consistent D1 view. Validate canonical decimal strings and compute the proposed cumulative amount only with `BigInt`; reject if it exceeds the original earning.
3. Submit one `db.batch()` that conditionally advances the guard only when its observed version still matches, binds a unique operation/idempotency token to that successful compare-and-swap, inserts the immutable reversal only when the same token is active, and clears pending-operation fields only after the insert succeeds. A stale version or failed predicate must not insert a reversal; the caller must check statement change counts and retry from a fresh consistent read.
4. Add a database trigger so direct reversal inserts without the matching active guard token fail closed. The trigger must also enforce original-earning identity (beneficiary, currency scale, allocation and mechanism). Ensure any failure after guard advancement rolls back the entire batch.
5. Make idempotency explicit: a duplicate key must return a deterministic already-processed result or a safe conflict, never create a second reversal. Never treat a retry as a new operation with a new key.
6. Prove in isolated D1 with concurrent tests that two individually valid reversals whose sum exceeds the original cannot both commit; two reversals whose sum equals the original can commit serially; stale-version requests cannot insert; duplicate retries do not duplicate entries; malformed/oversized values fail closed; and any trigger/insert error rolls back guard and ledger together.

**Critical review questions:** prove that the compare-and-swap update, token-gated insert, trigger and cleanup run in one D1 batch; verify result metadata and behavior on zero-row conditional statements; test real concurrent Worker requests against the disposable local D1/appropriate D1 test harness, not just sequential unit calls. If these guarantees cannot be demonstrated, keep the writer blocked and evaluate a stronger database-side transaction mechanism instead. Do not use SQLite `SUM/CAST` or JavaScript `Number` for arbitrary-precision `amount_units`. No production migration, payout, deployment, or merge is authorized by this design note.


## Required isolated concurrency test matrix (before implementation approval)

The writer must not be considered safe from unit tests of the pure validator alone. The implementation PR must demonstrate all cases below against the actual D1-compatible Worker/database path, with every test using disposable local data:

| Case | Starting state | Concurrent/action pattern | Required result |
|---|---|---|---|
| Aggregate overrun | earning = 100; reversed = 0 | Two distinct requests attempt 60 and 50 | At most one commits; final reversed total <= 100 |
| Exact exhaustion | earning = 100; reversed = 0 | Two distinct requests attempt 60 and 40 | Both may commit serially; final total = 100 |
| Stale version | guard version = v | Two requests read v and race | One compare-and-swap wins; stale request refreshes and revalidates before retry |
| Duplicate retry | same idempotency key submitted twice | concurrent duplicate requests | Exactly one ledger row; both responses are deterministic |
| Same key, different payload | key already bound to amount 40 | retry same key with amount 41 | Conflict/fail closed; no second row |
| Insert/trigger failure | valid guard update followed by forced invalid reversal | one batch | Full rollback; guard/version and ledger unchanged |
| Direct bypass | no active matching guard token | attempt direct reversal insert | Trigger rejects the insert |
| Identity mismatch | target earning belongs to another beneficiary/allocation/mechanism/scale | attempted reversal | Rejected; no guard balance consumed |
| Huge amounts | canonical decimal strings beyond Number safe range | normal and concurrent cases | Exact BigInt arithmetic; no numeric SQL aggregate/cast |
| Invalid amount | zero, leading zero, sign, decimal point, whitespace, non-digit | attempted reversal | Rejected before any durable change |

### Required assertions and evidence

- Assert the exact number of inserted rows and the final guard state after each race, not just HTTP status codes.
- Capture D1 batch statement metadata and prove that a failed conditional update cannot be followed by a successful insert; if D1 continues later batch statements after a zero-row update, the insert must be gated by a database condition/token rather than application assumptions.
- Verify all failures roll back the entire operation and that retry after an ambiguous network failure reuses the same idempotency key.
- Run the same concurrency cases repeatedly to expose scheduling-dependent defects.
- Preserve test logs and exact commit SHA in the execution register. Until all cases pass on the exact head, keep cumulative reversal writes disabled.


## D1 batch semantics clarification — 2026-10-21

Official Cloudflare D1 documentation states that `D1Database.batch()` executes statements sequentially as a transaction and rolls back the batch when a statement **fails**. A conditional `UPDATE` that successfully affects zero rows is not itself a SQL error, so a zero-row compare-and-swap must not be treated as an automatic batch abort.

Source: https://developers.cloudflare.com/d1/worker-api/d1-database/#batch

Implementation consequences for the future cumulative-reversal writer:

- A version-checked guard update returning `meta.changes === 0` is not sufficient by itself to stop later statements in the same batch.
- The reversal insert must have a database-enforced predicate/trigger requiring the exact operation token to be active for the original earning and expected guard version; a missing, stale, or already-consumed token must cause the insert statement itself to fail, so D1 rolls back the whole batch.
- The writer must inspect the result metadata for every conditional statement and fail closed on unexpected change counts. Do not report success merely because the batch promise resolved.
- A token table or guard row must be protected against direct insert bypasses and token reuse. Same-key retries must return the existing deterministic outcome; reusing a key with a different amount must conflict.
- This clarification is design research only. No writer, migration, production change, or payout is authorized by this note.

This tightens the previously listed test requirement: explicitly test a stale/zero-row guard update followed by an attempted reversal insert and prove the trigger rejects the insert and the entire batch leaves both guard and ledger unchanged.


## Guard/token protocol ordering review — 2026-10-21

A disposable in-memory SQLite prototype was used to exercise the proposed transaction ordering before any migration or production writer is introduced. The prototype is design evidence only; it is not committed application code and is not a Cloudflare D1 concurrency proof.

### Ordering that survived the prototype

1. Read the canonical guard state and complete ledger slice; validate every decimal string and calculate `old cumulative + proposed amount` with `BigInt`. Confirm the result is at or below the original earning and matches the observed guard version.
2. In one D1 batch, insert a unique pending operation-intent row bound to the earning, idempotency key, amount, proposed cumulative value, and expected version. A database trigger rejects an intent whose expected guard version is already stale or whose proposed cumulative value exceeds the original earning.
3. Conditionally advance the guard using the observed version and empty pending-token field, setting the exact intent token and incrementing the version. Never infer success from the batch promise alone; inspect the update's change count.
4. Insert the immutable reversal only if a trigger can find that exact pending intent and active guard token, with matching earning, beneficiary, allocation, mechanism, currency/scale, amount, and idempotency key.
5. Mark the intent committed only after the reversal row exists, then clear the pending token in the same batch. Any SQL/trigger failure must roll back intent, guard, and reversal together.
6. If a conditional guard update affects zero rows, a later insert must still fail at the database trigger; D1 does not promise to abort a batch merely because an UPDATE changed zero rows.

### Prototype outcomes

- [x] A reversal of 60 against earning 100 committed; a subsequent 41 was rejected and left the guard at 60 with exactly one reversal row.
- [x] Reversals of 60 and then 40 committed serially; the final guard reached exactly 100 with two reversal rows.
- [x] A direct reversal insert without a matching active token was rejected.
- [x] A stale-version attempt was rejected without changing the guard or ledger.
- [x] The transaction ordering is compatible with rollback-on-trigger-failure in the SQLite prototype.
- [!] This prototype did not test true concurrent Worker requests, Cloudflare D1's returned metadata, historical guard reconciliation, or every retry/error path. Those remain mandatory acceptance tests.

### Important limitation and implementation gate

The database can validate canonical strings, identity, version/token linkage, and the upper bound. It cannot safely calculate arbitrary-precision decimal-string addition using ordinary SQLite `SUM`/`CAST`. The trusted writer must therefore use `BigInt` to prove that the proposed cumulative string equals the exact prior cumulative value plus the proposed amount, and must fail closed if the ledger slice and guard disagree. A guard must never be initialized from an incomplete or inconsistent history.

Do not consider this protocol implemented or safe for settlement until the real Worker/D1 test harness proves concurrent overrun prevention, exact-cap completion, same-key same-payload idempotency, same-key different-payload conflict, stale/zero-row CAS failure, direct bypass rejection, identity mismatch rejection, forced insert/trigger rollback, huge amounts, and full historical reconciliation. Keep PR #15 draft/open; no merge, deployment, or payout is authorized.
