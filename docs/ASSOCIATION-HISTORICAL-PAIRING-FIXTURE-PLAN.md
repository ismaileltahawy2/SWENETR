# Association Historical Pairing — Fixture and Compatibility Plan

Date: 2026-11-09  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Status: static fixture review; design only; no migration or writer authorization

## 1. Existing populated-history baseline

`tests/migration-historical-backfill.test.ts` already contains a useful test named:

`0078 preserves a populated Association minor-unit reward and TAHAWY claim through the remaining migration tail`

Its setup is materially important:

1. It enables SQLite foreign keys and reads the checked-in migration directory.
2. It applies every full migration filename, in lexical order, through `0078_association_tahawy_aggregate_pool_cap.sql`.
3. It seeds a verified canonical product, seller and recipient, a fulfilled source order, an immutable commission allocation, and three fulfilled same-product sales for the recipient.
4. It seeds one positive minor-unit Association reward (`1`), one positive TAHAWY Association reward (`400`) for the same allocation/merchant/product, and an existing TAHAWY claim referencing that reward. The values are denomination-specific and intentionally not numerically equal.
5. It applies the remaining migration tail and verifies the historical reward facts and claim remain unchanged; duplicate claim, claim mutation/deletion, and an unpaired TAHAWY reversal are rejected.

Keep this test and its existing historical claim baseline intact. It proves preservation of one paired-identity case with different denomination amounts; it does not prove that every historical reward has a counterpart.

## 2. Harness guarantees and limits

- The fixture uses in-memory Bun SQLite with `PRAGMA foreign_keys = ON`.
- `applyMigration` reads the exact SQL file and executes non-comment SQL. The test sorts complete filenames, not numeric prefixes, so known duplicate migration prefixes are retained in deterministic lexical order.
- The fixture seeds rows before the migration tail and then verifies preservation after the tail. This is the correct shape for testing forward-only migration compatibility.
- It is not a Cloudflare D1/Worker integration test, does not exercise the production fulfillment handler, and does not prove concurrent requests or production database state.

## 3. Historical divergence cases still missing

The existing test contains one minor reward and one TAHAWY reward with the same identity, but it does not cover legacy one-sided projections. A future pairing migration must not invent missing historical counterpart rows or fabricate evidence.

Add a separate populated-history compatibility case, seeded immediately before the proposed pairing/cohort migration (after all prerequisite existing migrations, including the current 0159 cap guards), with separate allocations for:

- **Minor-only legacy row:** a historical minor-unit Association reward with no TAHAWY reward / no TAHAWY source entitlement.
- **TAHAWY-only legacy row:** a historical positive TAHAWY reward with no minor-unit Association reward. If a historical claim already exists, preserve it exactly; do not synthesize a minor reward or pairing row.
- **Divergent dual projection:** retain the current baseline shape where both rows exist for the same beneficiary/product but their denomination amounts differ; preserve any existing claim and source facts.
- **Existing TAHAWY remainder/surplus:** where the pre-migration schema permits it, seed a historical Association TAHAWY surplus entry and assert its exact amount, reason, allocation, currency and idempotency identity survive unchanged.

Use separate allocations/orders for one-sided cases so uniqueness constraints such as `UNIQUE(order_id, merchant_id)` are not bypassed or conflated. Seed only facts that the pre-migration schema genuinely allowed. Do not insert synthetic zero-valued reward rows.

## 4. New post-migration fixture — separate from legacy history

After a future pairing/cohort schema is explicitly approved, add a separate fresh-data test that applies the complete migration chain first, then creates new allocation-scoped cohort and pairing facts. It must cover:

- An immutable cohort header and exact member rows, including members whose floor share is zero in one denomination.
- A positive TAHAWY entitlement paired to the exact allocation/order/beneficiary/product/canonical identity/policy evidence.
- An optional positive minor-unit reward FK only when a positive minor reward exists; NULL must represent the explicitly evidenced zero-minor case, never a fabricated zero-value reward.
- No pair or cohort backfill for the historical one-sided/divergent rows above.
- Rejection of duplicate cohort members, duplicate reward FKs, cross-allocation/order/beneficiary/product mismatches, orphan/dangling pair rows, missing positive TAHAWY pairings, and an incorrectly asserted zero-minor state.
- Independent exact minor-unit conservation and arbitrary-precision TAHAWY conservation; no cross-denomination addition.
- Eligibility-race rollback, incomplete projection rejection, idempotent replay, and commit-then-lost-ack readback.

The exact pair/cohort schema and whether every historical source family is eligible for any future claim remain separate design/owner-review questions. This fixture plan does not answer them.

## 5. Migration compatibility rules

1. Preserve the current 0078 historical baseline without rewriting its source facts.
2. Never backfill a pair/cohort from matching-looking merchant/product IDs alone. Backfill would require complete, trusted allocation/order/beneficiary/product/policy/eligibility evidence and an approved deterministic rule; otherwise leave the legacy rows explicitly unpaired.
3. Keep historical claims, rewards, and surplus immutable. A future forward-only writer may require new pair/cohort evidence for new entitlements without pretending legacy rows possess it.
4. Keep Association outside generic partial reversal until both denomination projections, any TAHAWY claim compensation, and the exact cohort evidence can be corrected atomically.
5. Preserve migrations 0038/0079/0157/0158/0159 and do not weaken their historical immutability, full-claim compensation, paired-reversal, or arbitrary-precision cap guards.

## 6. Review conclusion

The smallest safe fixture change is additive: retain the existing 0078 baseline; add a separate pre-new-migration legacy-divergence fixture; and add a distinct post-new-migration fresh-cohort/pair fixture only after the schema is approved. Do not retrofit the old baseline with fabricated pair rows, and do not create the migration or writer as part of this review.

No runtime source, test, schema, migration, financial row, claim, payout, reserve release, deployment, or merge changed in this review.


## 7. Exact current-migration seed-point audit — 2026-11-09

The actual migration guards were re-read on the active branch, including 0039, 0075, 0079, 0119, 0157, 0158, and 0159. This narrows the fixture setup rules:

- Migrations 0039 and 0157 are transition guards: 0039 blocks new minor-unit cancelled/reversed inserts and status transitions; 0157 blocks a new TAHAWY Association transition to reversed. Neither migration requires a counterpart row when a held Association reward is inserted.
- Migration 0158 validates each newly inserted projection independently. The minor-unit row must independently match a fulfilled order/allocation/currency, active Association membership, beneficiary-owned active product, and verified canonical identity; the TAHAWY row additionally matches the allocation rule version. It does not JOIN the opposite reward table or require a paired row.
- Migration 0159 replaces the exact TAHAWY pool-cap triggers. It does not introduce a cross-projection pairing requirement. Therefore, for a future migration appended after the current migration tail, a minor-only or TAHAWY-only historical fixture can be seeded after all current migrations (through 0159), provided each inserted row independently satisfies 0158 and the exact pool cap. Use separate allocations/orders and do not use terminal statuses.
- Migration 0119 is a BEFORE INSERT guard for new aggregation claims. It requires a non-NULL source minor amount backed by an exact matching Association minor reward. It does not retroactively rewrite or validate already-persisted claims. Consequently, a TAHAWY-only row created after 0159 must have no newly created claim. If preservation of a pre-existing claim attached to a TAHAWY-only historical source is required, use a separate migration-tail fixture: create the TAHAWY source and claim after 0075 has installed source-owner/amount validation but before 0119 is applied, then apply the remaining tail and assert the exact existing claim survives. The historical claim must be recorded as legacy evidence, not treated as newly claimable under the current 0119 contract.
- Migration 0075 validates Association claim ownership, source entitlement identity, TAHAWY amount, and currency; its Association branch does not require a minor reward. Migration 0119 adds the later exact minor projection requirement for new claims. Keep these two historical phases distinct in the test setup.
- Migration 0079 protects reversal of a claimed Association TAHAWY source with a compensating aggregation-book reversal; 0157 independently blocks the new Association TAHAWY reversal transition pending paired controls. Neither authorizes generic partial reversal.

This audit supports fixture construction only. It does not authorize adding the tests now, changing claim lookup, relaxing 0119, inferring pair identity, or changing any production source, migration, or financial behavior. No code or test was changed in this checkpoint.


## 8. Additive one-sided legacy fixture — 2026-11-10

An additive case has been added to `tests/migration-historical-backfill.test.ts` in commit `a6ca5a410b2e6817c710d015676a235a97193b89`. It seeds separate pre-tail allocations for a minor-only Association reward and a TAHAWY-only Association reward, applies the remaining migration chain, then asserts both original rows and the absence of fabricated counterparts remain unchanged. It also asserts that a new TAHAWY aggregation claim against the TAHAWY-only row is rejected by the current source guard.

This is deliberately separate from the existing divergent dual-projection + pre-existing claim baseline. It creates no synthetic pair/cohort, no claim for the TAHAWY-only record, and no production behavior. Exact-head CircleCI verification is pending; do not mark this fixture tested until that result is confirmed.


### Exact-head verification — 2026-11-10

CircleCI `ci/circleci: verify` passed for the fixture commit `a6ca5a410b2e6817c710d015676a235a97193b89` and documentation follow-up `a045c1b315d377be07687d4d539e8d78277a012d`. The latest PR head documentation commit `116aba03d2920ad8a76223da4ffc32fc1fa66f93` also reports success. This is configured CI evidence for the migration-backed test suite, not local Bun execution or hosted D1 proof.
