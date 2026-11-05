# TAHAWY partial-compensation bridge — harness trust-boundary audit

Date: 2026-11-05  
Scope: PR #72, branch `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed head before this documentation commit: `8a1e53a0e87b0352c79b5b8abcb010f51a7ed7a4`

## Verification state

The GitHub combined commit status for the exact reviewed head returned:

- `ci/circleci: verify = success`
- CircleCI job: https://app.circleci.com/workflow/751934b6-e8b8-4f56-9089-8a17492bb7d0/job/b762af73-1f15-4f18-af47-a24d373ca08b
- No GitHub Actions workflow runs were returned for this SHA.

The success is evidence that the configured CI job passed on this exact head. It is not evidence that the test-only bridge is equivalent to the full production source schema or that D1 concurrency behavior is proven.

## Files inspected

- `tests/tahawy-partial-compensation-legacy-bridge.test.ts`
- `migrations/0064_fixed_commission_components_and_referral_ledgers.sql`
- `migrations/0069_association_reward_tahawy_ledger.sql`
- `migrations/0071_referral_tree_reward_tahawy.sql`
- `migrations/0072_tahawy_aggregation_book.sql`
- `migrations/0079_tahawy_source_reversal_requires_compensation.sql`
- `migrations/0116_tahawy_aggregation_source_reservation.sql`
- `migrations/0117_tahawy_claim_requires_fulfilled_order.sql`
- `migrations/0119_tahawy_aggregation_source_amount_required.sql`
- `migrations/0138_referral_reward_beneficiary_snapshot_guard.sql`
- `migrations/0140_referral_reward_identity_append_only.sql`
- `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md`

## What the current test does prove

The test file executes the actual SQL text of migrations 0072 and 0079 in an in-memory SQLite database, then installs a test-only bridge prototype. It has useful focused cases for:

- preserving the legacy full-reversal exact-amount behavior;
- blocking source terminal transition while partial compensation is below the claim;
- allowing exact cumulative partial compensation;
- rejecting a one-unit over-cap insert;
- preventing legacy-full and partial compensation from coexisting in either insertion order;
- keeping referral-tree and Association terminal guards separate;
- decimal-string arithmetic beyond JavaScript's safe integer range;
- same-key exact replay and changed-payload conflict behavior;
- rollback of both inserted evidence and the source transition;
- rejecting malformed TAHAWY amount strings;
- rejecting missing, non-held, and wrong-family source rows;
- append-only partial-compensation facts.

These are meaningful prototype-level checks and must be retained.

## Exact trust-boundary gap

The harness currently creates only these source stubs:

```sql
CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, status TEXT NOT NULL);
CREATE TABLE association_reward_tahawy (id TEXT PRIMARY KEY, status TEXT NOT NULL);
```

Those stubs omit fields present in the real source ledgers. The bridge setup then runs only migrations 0072 and 0079; it does not execute migrations 0116, 0117, or 0119.

The real schema/source contracts are materially stronger:

- Migration 0064 defines referral-tree rewards with `beneficiary_user_id`, `order_id`, `allocation_id`, `amount_minor`, `currency`, and immutable attribution facts.
- Migration 0069 defines Association TAHAWY rewards with `merchant_id`, `order_id`, `allocation_id`, `amount_tahawy`, and `currency`.
- Migration 0116 contains a source-status predicate, but direct SQL review and the new realistic harness show it does **not** reject a source/account beneficiary mismatch; it also permits claims against already-cancelled/reversed sources because those statuses are excluded from its rejection predicate.
- Migration 0117 requires the source order to be fulfilled.
- Migration 0119 requires the claim's source minor amount and currency to match the source entitlement (for Association, via its matching `association_pool_rewards` row).
- Migration 0072 binds a legacy full reversal to its claim across account, route, source family/id, full TAHAWY amount, source amount, currency, minor digits, FX snapshot tuple, and choice-policy version.

The prototype's partial-insert source trigger currently checks that the referenced claim is a claim and that a source row with the expected family/id is held. Since the harness source stubs have no beneficiary, amount, currency, order, or allocation fields, it cannot demonstrate that the claim/source relationship was originally validated by the real 0116/0117/0119 guards. Nor can it demonstrate that the partial path preserves the same complete immutable claim context. The test helper inserts a fixed `source_amount_minor='100'`, `source_currency='EGP'`, and `source_minor_digits=2` without checking them against the stub source.

This is a harness limitation, not evidence that a live financial row was corrupted. No production bridge migration or writer is implemented by this test.


## Corrective guard contract for a future migration

A corrective migration must replace the existing trigger under the same name (drop/recreate; `CREATE TRIGGER IF NOT EXISTS` alone will not repair it). The intended predicate is fail-closed: every new claim must resolve to exactly one source row in the declared family, the source beneficiary must equal the claim account, and source status must be exactly `held`.

Proposed trigger body for review (design only; not committed as a migration and not executed):

```sql
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_requires_held_source;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_held_source
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NOT (
   (
     NEW.source_entitlement_type = 'referral_tree_reward'
     AND EXISTS (
       SELECT 1
       FROM referral_tree_rewards r
       WHERE r.id = NEW.source_entitlement_id
         AND r.beneficiary_user_id = NEW.account_user_id
         AND r.status = 'held'
     )
   )
   OR
   (
     NEW.source_entitlement_type = 'association_reward_tahawy'
     AND EXISTS (
       SELECT 1
       FROM association_reward_tahawy r
       WHERE r.id = NEW.source_entitlement_id
         AND r.merchant_id = NEW.account_user_id
         AND r.status = 'held'
     )
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires exact held source beneficiary');
END;
```

The corrected trigger must be applied after the existing 0116 migration and tested together with 0117 and 0119. The integration harness should then switch the three documented gap-reproduction cases into rejection assertions. A production migration must also account for any source-state transition race under D1 transactions; this SQL design alone is not concurrency proof.

## Required next test-harness work

1. Build disposable source fixtures with the real columns and required foreign-key parents for referral-tree and Association rewards. Do not silently substitute reduced source tables.
2. Apply the actual prerequisite schema and guards needed by migrations 0072, 0079, 0116, 0117, and 0119. If the complete migration chain is too large for this focused harness, create a separate explicitly named integration harness that applies the real prerequisite migrations in order; do not label a stubbed harness as equivalent.
3. Insert valid claims only through fixtures that satisfy beneficiary/account, source family/id, fulfilled order, source amount, and currency checks.
4. **Completed prospectively in migration 0152:** replace the 0116 claim trigger with a fail-closed exact-source-family, exact-beneficiary, exactly-`held` predicate. Regression tests now reject mismatched accounts, missing sources, non-held states, cancelled referral sources, and reversed referral/Association sources. This migration remains unapplied to deployed databases.
5. Keep the partial compensation table bound by FK to one exact claim. If future schema copies any claim context into partial rows, compare every copied field against the referenced claim in SQL; never accept caller-provided context as authority.
6. Preserve tests for exact cumulative cap, exact completion, legacy/partial mutual exclusion, malformed canonical TAHAWY strings, idempotency replay/conflict, append-only behavior, and rollback.
7. Add a Worker/D1 integration test for distinct-key concurrent attempts against the same claim, followed by authoritative readback. A serial in-memory SQLite test is not a concurrency proof.
8. Keep the immutable currency-definition release identifier as a separate blocker. Current claim/source records do not yet carry the complete approved precision provenance; do not infer it from Intl/ICU or silently seed a registry release.

## Disposition

- CI: passed on the exact reviewed head `8a1e53a0e87b0352c79b5b8abcb010f51a7ed7a4`.
- Prototype tests: present in the test suite; no separate local test command was run during this audit.
- Focused 0072/0079/0116/0117/0119 source-context harness: added; it uses realistic relevant source columns but is not a full clean migration replay.
- Migration 0116 beneficiary and terminal-source guards: defect reproduced and corrected prospectively by additive migration 0152; exact-held-source regression assertions added.
- Production partial-compensation schema/writer: not implemented or authorized.
- Migration 0152: committed to PR branch; not applied to any deployed database.
- D1 concurrency and exact primary readback: not proven.
- Currency precision release provenance: remains a blocker.
- No migration was executed or changed; no claim, compensation row, reward status, reserve, payout, or money movement was changed.
- PR #72 remains open and Draft. No merge or deployment was performed.


## Corrective migration and regression coverage — 2026-11-05

The source-beneficiary/status defect has now been addressed in a new additive migration:

- `migrations/0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql`
- It drops and recreates the existing `trg_tahawy_aggregation_claim_requires_held_source` trigger, rather than relying on `CREATE TRIGGER IF NOT EXISTS`.
- A claim now passes this guard only when its declared family resolves to the exact source row, the referral beneficiary or Association merchant equals `NEW.account_user_id`, and the source status is exactly `held`.
- The predicate is wrapped in `COALESCE(..., 0)` so a NULL/unknown predicate cannot bypass the rejection branch.
- Missing, mismatched, pending, cancelled, and reversed source rows fail closed. The existing 0117 fulfilled-order and 0119 exact source amount/currency guards remain in place.

The focused integration harness now applies the actual 0152 migration after 0072, 0079, 0116, 0117, and 0119. Its prior three defect-reproduction cases have been converted into rejection assertions; additional regression cases cover cancelled referral sources and reversed Association sources. The current test file contains 18 cases, including rejection of Association claims after the source enters an eligible state.

This is a corrective migration and test change committed to the PR branch only. It has **not** been applied to a deployed database. No historical ledger rows are rewritten. The harness is still a focused SQLite source-context fixture, not a full clean migration replay or D1 concurrency test. CI must pass on the exact final commit before this change can be considered verified; no local Bun test execution is claimed.

## Current disposition after 0152

- Migration 0116 source beneficiary/status gap: corrected prospectively by additive migration 0152; regression assertions added.
- Exact source amount/currency and fulfilled-order guards: still enforced by 0119 and 0117 respectively and covered by the focused harness.
- Exact-head CircleCI for the latest commit at the time of this note: pending; no GitHub Actions runs returned.
- Production migration application, D1 concurrency proof, full migration replay, immutable currency-definition release provenance, and production partial-compensation writer remain outstanding.
- PR #72 remains open, Draft, and unmerged. No payout, reserve release, SWENETR issuance, live-currency movement, deployment, or merge occurred.

## Follow-up regression coverage — source reservation transitions

Added three further regression cases to the focused harness:

- A claimed referral source cannot transition to `eligible`, `payable`, or `paid`; the row remains `held` after each rejected update.
- A claimed Association source cannot transition to `eligible`, `payable`, or `paid`; the row remains `held`.
- A claimed Association source cannot transition to `reversed` without its exact compensating reversal; the row remains `held`.

These cases exercise the existing 0116 no-release triggers together with 0079 terminal-state protection after the new 0152 claim guard. They are regression assertions only; no compensating entry or financial transition is performed. The focused harness now contains 21 test cases. Exact-head CI must be rechecked after this test-only commit.


## Follow-up — partial-compensation claim/source context guard in test harness

The test-only bridge harness was strengthened to require the exact claim to match its authoritative source fixture before accepting a partial-compensation row:

- Referral: claim account equals source beneficiary; claim TAHAWY amount, source minor amount, currency, and minor digits equal the referral source fixture; source status is exactly `held`.
- Association: the same comparisons bind the claim account to the source merchant and compare the source financial fields.
- Added negative cases for beneficiary/merchant mismatch, TAHAWY amount mismatch, source minor amount mismatch, currency mismatch, and minor-digit mismatch.

The fixture now carries these fields solely to exercise the guard contract. This is **test-only** and is not evidence that deployed source schemas currently persist an immutable currency-definition release ID. FX snapshot fields and choice-policy version remain immutable claim facts rather than duplicated partial-row inputs; the partial row stores only the exact claim FK and its compensation amount.

The focused harness still executes real migrations 0072 and 0079, then installs test-only bridge DDL. It does not apply 0116/0117/0119 or prove Worker/D1 concurrency, transaction serialization, or authoritative primary readback. No production migration, writer, source state, claim, compensation record, payout, reserve release, or money movement was changed.


### Source-schema alignment correction

A follow-up comparison against the actual source schema showed that `referral_tree_rewards` does not persist a TAHAWY amount column; it stores the live-currency minor amount and currency. The harness was corrected not to invent that field for referral sources or compare a converted claim TAHAWY amount against a nonexistent source fact. For Association, the source reward does carry its TAHAWY amount, so the fixture retains that comparison. The fixture's `minor_digits` value remains an explicit test contract only: production source rows do not currently carry the immutable precision-release tuple, and this harness cannot close that blocker.


### Association negative-fixture isolation

The additional Association precision-mismatch cases each use a distinct held source row. This is necessary because the real aggregation book has a unique claim index per source entitlement; reusing one source row in the same test would make the second claim fail at the uniqueness constraint before exercising the intended mismatch guard. The focused partial-compensation harness now contains 20 cases.


### Idempotency boundary strengthening

The legacy-bridge harness now exercises an identical replay under a different row ID at the cap boundary: the first 600-unit append is replayed, then a 400-unit append must still reach exactly 1,000 rather than being rejected as over-cap. A changed payload under the same claim/key remains a conflict. A separate case confirms that the idempotency key is scoped to the exact claim, so the same client key can be used for two distinct claims without cross-claim collision.

These are single-connection SQLite harness checks, not a concurrency proof. They do not establish Cloudflare D1/Worker transaction serialization, concurrent request behavior, or primary readback after a committed write. Those remain mandatory before any production writer or schema rollout.


### Referral cancellation terminal-state coverage

The test-only bridge now has a separate referral cancellation case. A 999/1,000 partial total must keep the source in `held` and reject `cancelled`; adding the final 1 TAHAWY permits the cancellation. This mirrors the existing `0079` referral trigger, which protects both `cancelled` and `reversed`. Association remains separately constrained by its actual `0079` trigger to `reversed` only. The focused harness contains 22 written cases.

This is still a single-connection in-memory SQLite test. It is not a D1 concurrency, Worker transaction, production migration replay, or deployed writer verification.


## Worker/D1 writer boundary inspection — 2026-11-05 02:17 Cairo

### Runtime implementation inspected

- `src/lib/commerce/referral-settlement-writer.ts`
- `src/lib/commerce/referral-settlement-sql.ts`
- `src/lib/commerce/d1-batch-readback.ts`
- `src/lib/commerce/referral-settlement-attribution.ts`
- `src/lib/commerce/partial-ledger-reversal.ts`
- `package.json`

### What exists in the current branch

1. The referral settlement writer accepts a narrow `Pick<D1Database, "prepare" | "batch">` interface and builds one ordered D1 batch containing the settlement header, reclassification rows, reward/surplus destinations, attribution children, audit event, and final status update.
2. Before that batch, it reads and validates source attribution and checks for an existing settlement. Those preflight reads are outside the batch. The writer therefore relies on database constraints/idempotency plus a complete post-batch readback; a read-before-write check alone is not a serialization guarantee.
3. After the batch, it verifies exact persisted row sets, settlement header/audit identity, reserve totals, and conservation aggregates. The existing helper treats a rejected batch acknowledgement as ambiguous and performs readback; it explicitly does not assume that a rejected promise proves rollback.
4. The writer's comments require a primary-session database, but the inspected writer signature does not itself acquire or prove a D1 session. The caller/runtime wiring that supplies the database handle must be traced before claiming primary-session consistency.
5. `partial-ledger-reversal.ts` is a pure BigInt validator. Its own contract says it does not authorize or persist reversals and requires a serialized database writer with atomic source/context/idempotency enforcement.
6. No production partial-reversal/TAHAWY-compensation D1 writer was found in the inspected implementation. The test-only SQLite bridge is not called by a Worker route and is not a D1 adapter.
7. `package.json` exposes `test:d1:local` via `scripts/test-d1-local.sh`, but no such command was executed in this inspection. The attempted lookup of a root `wrangler.toml` returned 404; this does not establish that no Cloudflare configuration exists under another filename or through Vite/Nitro configuration.

### Atomicity/concurrency conclusion

The existing referral settlement batch is a useful implementation precedent for grouping writes and verifying durable state. It is not a substitute for a partial-reversal writer, and this static inspection does not prove Cloudflare D1's transaction behavior under concurrent requests. In particular, the current code does not provide evidence that two distinct-key partial-compensation requests against one claim are serialized with a single exact cumulative-cap decision, or that a source terminal-state transition and its final compensation row share one atomic write boundary.

Do not create a fake concurrency test by running two promises against one in-memory SQLite connection. The next implementation gate is to identify the actual Worker request/runtime entry point and D1 binding/session acquisition, then design a disposable D1/Worker integration test around the real service boundary. That test must race distinct idempotency keys against one claim, assert no over-cap result, test exact replay and changed-payload conflict, force a failure between append and source transition, and verify authoritative primary readback after each outcome.

### Current status

- Static source inspection: completed for the files listed above.
- Local Bun tests / local D1 emulator: not run in this step.
- Cloudflare D1 concurrent-write proof: not established.
- Production partial-compensation writer/schema: still absent and not authorized for implementation as a financial behavior change.
- No migration, source row, claim, compensation entry, reserve, payout, wallet, or money balance was changed.


## Follow-up: actual Worker binding, request entry points, and D1 test boundary

A deeper trace of the current branch corrected and narrowed the earlier runtime uncertainty.

### Actual Worker and D1 wiring

- `app.manifest.json` opts this app into D1 with `"db": true`.
- `src/lib/bindings.server.ts` imports `env` from `cloudflare:workers` and exposes the optional `DB?: D1Database` binding through `bindings()`.
- `vite.config.ts` enables the Cloudflare Vite plugin using `wrangler.cloudflare.jsonc` when `SWENETR_CLOUDFLARE=1`; `wrangler.jsonc` is explicitly documented as local build/dev placeholder configuration, not the authoritative deploy config.
- `src/server.ts` is the Worker entry and delegates each request to TanStack Start's server entry with the supplied `env` and execution context.
- `src/lib/api/commerce.functions.ts` is the server-function request layer. `updateOrderStatus` obtains `requireDb().withSession("first-primary")`; its fulfillment flow calls `settleHeldReferralReserve` after the fulfillment/commission batch. The dedicated `settleMyFulfilledReferralReserve` endpoint also explicitly obtains `requireDb().withSession("first-primary")`, authenticates the actor, and calls the same writer.

Therefore the direct settlement endpoint and the fulfillment handler do explicitly request a first-primary D1 session. The writer itself accepts only the prepare/batch subset and relies on the caller to supply the correct session; it does not acquire one internally. This narrows the prior concern: the dedicated endpoint's primary-session selection is present in source, but live Worker execution and session-consistent readback have not been exercised in this audit.

### What the current D1 test script actually does

- `wrangler.d1-test.jsonc` binds a local-only database named `swenetr-d1-test-only` with the all-zero placeholder ID.
- `scripts/test-d1-local.sh` repeatedly applies migrations using Wrangler `--local`, checks the migration ledger, schema columns/tables/triggers/views, and owner-policy defaults.
- This is a local D1 migration/schema smoke harness. It does not boot the Worker, invoke TanStack server functions, call the production settlement writer through the Worker binding, or issue concurrent D1 requests.
- `tests/referral-settlement-writer-sqlite.test.ts` applies the full SQL migration directory to Bun's in-memory SQLite, then supplies a handwritten D1 adapter. Its `batch()` runs a synchronous SQLite transaction and can simulate a lost acknowledgement after commit. It tests useful writer behavior, but it is not Cloudflare D1 or workerd concurrency evidence.

### Current conclusion after tracing the call path

1. The settlement writer is reachable from real server-function code, and both observed entry points select `first-primary`.
2. The existing writer's test is a SQLite adapter test, not a D1 Worker integration test.
3. The existing `test:d1:local` script validates local D1 migrations/schema only; it does not test request routing, binding/session propagation, settlement writer behavior, or concurrent writes.
4. No production partial-compensation writer or endpoint exists in the inspected branch. The pure BigInt validator remains non-persistent.
5. A valid next test needs to boot the built Worker under workerd/Wrangler with the local test-only D1 binding and invoke the actual server-function endpoint. It must then exercise concurrent requests against the same claim using distinct idempotency keys and verify final rows via a first-primary readback. Until this exists and runs, D1 concurrency and transaction behavior remain unproven.

No code path, migration, or financial behavior was changed by this inspection. No local D1 script or Worker test was executed.


## Existing real Worker/D1 integration harness discovered

A further inspection found that this repository already has a more capable local integration harness than the migration-only script:

- `scripts/test-http-rpc-security.mjs` builds/boots the actual Cloudflare Worker with Wrangler local D1, seeds a disposable D1 database, discovers TanStack server-function RPC IDs from the built Worker, and invokes those functions over HTTP.
- It already exercises real Worker/D1 concurrent stockout route requests, same-key retries, first-hop fork prevention, and competing next-hop attempts.
- It also invokes the real fulfillment server function and settlement writer through Worker/D1. Existing fault-injection cases force destination-row and route-role insertion failures, verify that no settlement header or partial destination facts remain and that the referral reserve remains pending, then remove the injected trigger and retry successfully.
- The script supports a local-only commit-then-throw batch acknowledgement fault through the test-only binding alias, and verifies recovery from the actual D1 state.
- Package script `test:http-rpc-security` builds the Cloudflare Worker in fault-test mode and executes this HTTP RPC harness.

This materially improves the test strategy: the next step should extend this existing Worker/D1 harness rather than create a parallel fake D1 adapter. However, the currently inspected cases do **not** race two partial-compensation requests against the same claim. They establish real D1 concurrency for stockout route operations and real D1 rollback/recovery for referral settlement, not the absent partial-compensation writer's cap/idempotency semantics. The partial-compensation writer and endpoint still need to be implemented only after its schema/transaction contract is approved and its dedicated test fixtures are defined.

No harness command was run in this inspection. The findings are source-level only.


## Ordered implementation gate: production partial-compensation writer contract

This is an architecture/test acceptance contract, not authorization to change financial behavior. It is recorded before implementation because no production partial-compensation writer or endpoint currently exists.

### A. Write boundary and source lifecycle

1. A partial compensation request must identify one exact aggregation claim row and one exact source entitlement row. It must not resolve a source by product, beneficiary name, or a broad account query.
2. The source family must be one of the explicitly supported families (currently referral tree reward or Association TAHAWY reward); every family-specific source lookup must verify the claim's exact beneficiary/account and immutable source context available in the schema.
3. A compensation append and any source terminal-state transition must be submitted in one D1 atomic write batch. The append must precede the source status update so the existing source guard can observe it. A failure in either operation must leave neither operation partially committed.
4. Referral terminal transitions include `cancelled` and `reversed`; Association currently guards `reversed` only. Do not silently broaden Association lifecycle semantics in this implementation. Any expansion needs a separate policy decision and migration review.
5. A source may enter a terminal state only when the exact claim's cumulative compensation equals the exact claim amount. Below-cap attempts must fail closed; over-cap attempts must fail closed. No payout, live-currency conversion, wallet transfer, or surplus movement is part of this writer.

### B. Exact arithmetic, idempotency, and concurrency

1. All TAHAWY amounts remain canonical positive decimal strings and are accumulated using exact decimal-string/BigInt logic; no JavaScript Number, SQLite INTEGER/REAL, or SQLite SUM may be used for TAHAWY totals.
2. Idempotency is scoped to the exact claim: same claim + same key + same payload returns the already committed result; same claim + same key + changed payload is a conflict; the same key on another claim is independent.
3. The writer must make the cumulative-cap decision and append under a D1 serialization boundary that is proven by the Worker/D1 integration test, not inferred from an in-memory SQLite adapter or from preflight reads.
4. Two concurrent requests with distinct idempotency keys against one claim must never produce a cumulative total above the claim amount. Test at least a boundary race where the two amounts individually fit against the initial remainder but their sum exceeds it; assert the persisted total and each request outcome.
5. A same-key concurrent replay must produce one durable append. A changed-payload replay must not add a second row. After simulated response loss, the retry must resolve from first-primary readback without duplication.

### C. Required Worker/D1 integration scenarios

Extend `scripts/test-http-rpc-security.mjs` only after the production writer and RPC entry point exist. Reuse its disposable local Worker/D1 setup and helpers. Required scenarios:

- exact partial append below cap, then exact completion;
- reject zero, malformed, noncanonical, negative, and over-cap amounts;
- same claim/key/exact payload replay; same claim/key/different payload conflict; same key on another claim;
- two concurrent distinct-key requests racing the remaining claim balance;
- concurrent same-key requests;
- inject a failure on source status update after the compensation insert is staged and assert no partial durable write;
- inject a failure on compensation insertion and assert source status remains unchanged;
- reject wrong source family, wrong beneficiary/account, non-held source, and mismatched source financial context;
- verify Referral cancelled/reversed and Association reversed behavior separately, preserving their currently different policies;
- query the final claim total, compensation rows, source status, and idempotency evidence directly from the local D1 database after each scenario.

The existing HTTP harness already demonstrates same-key concurrent settlement for a *different* settlement writer and rollback/recovery for referral settlement. Those tests are precedent, not coverage of this new writer. The SQLite bridge's 22 cases remain unit/harness evidence only.

### D. Gate to implementation and release

Do not add a production migration, RPC endpoint, or persistent writer until the source table/claim schema and the above contract are reviewed against all source families. Once implemented, require the full local Worker/D1 HTTP harness, existing unit suite, typecheck/build, and exact-head CircleCI success. Keep the PR draft until the implementation is reviewed; no production migration rollout or financial movement is authorized by these tests.


### Schema compatibility findings — must be resolved before migration design

Inspection of migration `0072_tahawy_aggregation_book.sql` adds two constraints to the implementation gate:

- `tahawy_aggregation_book_entries.idempotency_key` is currently globally UNIQUE, not scoped to a claim. If the partial-compensation API promises that the same client key is independent across claims, it must use its own compensation table with `UNIQUE(claim_entry_id, idempotency_key)` (as the test-only bridge does), or explicitly revise that promise. Do not silently reuse the global claim-book key.
- The original claim-book schema permits exactly one legacy `reversal` per claim through `uq_tahawy_aggregation_single_reversal`, and its reversal trigger requires the reversal amount and all source/FX snapshots to equal the entire original claim. Partial rows therefore must remain a distinct append-only evidence family; they cannot be represented as multiple legacy reversal entries without a deliberate schema redesign.

The existing claim row contains exact `amount_tahawy`, `source_amount_minor`, `source_currency`, `source_minor_digits`, account/source identity, route choice, and FX snapshot context. The production writer must bind every field it relies on to the claim and source rows, and must not fabricate a source precision release/version absent from the actual source schema. The bridge's fixture-only `minor_digits` source columns are not proof that production entitlement tables carry those columns.


## Exact-head CI recheck — 2026-11-05 00:22Z

Rechecked PR #72 after the latest documentation commits. The exact current head `cad5c0dabcd3266f583bea1d9aff36d608fe3af3` reports `ci/circleci: verify = success`. The branch name is explicitly included in `.circleci/config.yml`'s Cloudflare/ledger allow-list, whose verify job runs the Cloudflare Worker build and `bun run test:http-rpc-security` in addition to the normal checks. This is configured pipeline evidence for the exact head; the CircleCI job detail page was not readable through the available inspection route, so no per-step log excerpt is claimed.

The success still does not prove partial-compensation behavior: the current HTTP/RPC harness has no partial-compensation table, writer, RPC, direct-SQL cap test, or same-claim competing-key test. The TAHAWY exact-decimal database-enforcement blocker in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` remains active. No code, migration, financial state, merge, or deployment changed in this recheck.


## 2026-11-05 — Production source-schema alignment for the bridge harness

- Corrected the disposable source fixtures to match the relevant production columns rather than inventing precision fields. Migration `0064` defines `referral_tree_rewards` with `beneficiary_user_id`, `amount_minor`, `currency`, and `status`; migration `0071` adds `amount_tahawy`. The production table does not persist `minor_digits`.
- Migration `0069` defines `association_reward_tahawy` with the TAHAWY amount, currency, merchant, allocation/order identity, and status; it does not contain `amount_minor` or `minor_digits`. The existing aggregation-choice handler obtains Association source minor units from the linked `association_pool_rewards` row by order, allocation, merchant, and currency. The test-only source guard now mirrors that linkage.
- Strengthened the test-only source guard to compare Referral claim TAHAWY amount, source minor amount, currency, beneficiary, and held status to the exact reward row. Association checks compare claim TAHAWY amount and beneficiary to the TAHAWY reward, and source minor amount/currency to the linked pool projection; only the TAHAWY reward's `held` status is an eligibility predicate, matching the current production handler.

- Added test-only negative cases proving Association linkage rejects mismatched pool `allocation_id`, `order_id`, and `merchant_id`. The linked pool row's own `status` is intentionally not promoted into a new eligibility condition because the production handler does not currently check it.
- Removed false test assertions that treated source `minor_digits` as persisted production evidence. The source fixtures now explicitly assert that neither source table contains a `minor_digits` column.
- **Remaining precision blocker:** the claim still stores `source_minor_digits` resolved at choice time by runtime `Intl`; the actual source reward and pool schemas do not carry a currency-definition release ID or immutable precision snapshot. The test-only bridge therefore cannot validate precision provenance. No runtime-derived or guessed version may be written into historical claims. A coordinated registry/source snapshot design is still required before any production partial-compensation schema or writer.
- Static schema/source alignment and authored test changes only. The new exact-head CircleCI run was pending at `067514b603f3722e980d356d87d783f0fd8f4e7d` when checked; no test result is claimed here. No production migration, API writer, source transition, payout, reserve release, merge, deployment, or money movement occurred.


## TAHAWY claim precision-source enforcement gap — 2026-11-05 00:38Z

A source-level recheck of the live branch handler and migrations `0064`, `0069`, `0071`, `0117`, `0119`, and `0152` closes an important distinction between amount linkage and precision provenance:

- `recordMyTahawyAggregationChoice` loads the source reward's amount, currency, status, and source minor amount (for Association, through the linked `association_pool_rewards` row). It requires the authenticated beneficiary, a fulfilled order, and a held TAHAWY source. It then calls `getCurrencyMinorDigits(source.currency)` at claim-choice time and persists that runtime result as `source_minor_digits`.
- Migration `0119` validates the exact source minor amount and currency; `0117` validates the fulfilled source order; `0152` validates exact source family, beneficiary, and `held` status. None can validate source-time currency precision or a registry release because neither source family nor its linked allocation/order currently persists that tuple.
- Referral rewards link to `allocation_id` and `order_id`; Association TAHAWY rewards link to the same allocation/order identity and the source minor amount is read from the matching `association_pool_rewards` projection. These parent links provide the future lineage path, but the parent rows currently lack the approved immutable precision tuple too.
- **Policy/implementation mismatch:** the current handler can still create a TAHAWY aggregation claim for a legacy source whose precision provenance is unknown by resolving the currency through the current runtime `Intl` data. This conflicts with the design contract that precision-dependent TAHAWY claims must fail closed for unknown historical provenance. Do not fix this by assigning a current release to old rows; the handler needs a future coordinated gate after source tuple propagation. This is a confirmed blocker, not a production change authorization.
- The Association source query and the current claim handler require `association_reward_tahawy.status='held'` and join the matching pool row by order, allocation, merchant, and currency. They do not require `association_pool_rewards.status='held'`. The test-only bridge guard now mirrors that existing eligibility boundary; it must not introduce a stricter pool-status condition without a separate business rule.
- The current claim's `source_minor_digits` remains a claim-time runtime observation, not proof of the source sale's original precision. No source precision release ID exists to compare. Legacy claims and source rows must remain explicitly unverified; no backfill or reinterpretation.

**Disposition:** static code/migration review and test-fixture alignment only. No production handler, schema, migration, source status, claim, financial amount, payout, merge, or deployment changed. Registry/source tuple propagation remains a prerequisite before partial-compensation persistence work can be treated as precision-safe.


## Exact-head verification after Association source-lineage test expansion — 2026-11-05 00:43Z

- Added test-only Association negative cases for mismatched pool projection `allocation_id`, `order_id`, and `merchant_id`. Each case uses a distinct Association TAHAWY source row and its corresponding pool projection, avoiding collisions with the source-claim uniqueness constraints.
- The guard continues to require `association_reward_tahawy.status='held'` and exact claim beneficiary, TAHAWY amount, currency, and linked pool minor amount. It does not require a particular `association_pool_rewards.status`, because the production aggregation-choice handler does not currently impose that predicate. No new eligibility rule was introduced.
- Corrected the prior wording that described the linked pool projection as a “held pool reward”; that phrase incorrectly implied a status requirement.
- CircleCI `ci/circleci: verify` is **success** on exact current PR #72 head `b9e37490467f17ea023df1a9e85fb06bd98a6505` (workflow job `736d6824-1b5f-40df-858b-411f144d0ed5`). The configured branch job runs `bun run test` and the local D1 migration smoke test; this test-only change is therefore covered by the repository's configured unit suite at this exact head.
- This does not establish Worker/D1 partial-compensation writer semantics, production schema compatibility for a future migration, hosted D1 concurrency, or precision-registry provenance. The test bridge remains disposable/in-memory SQLite. No production migration, API writer, payout, reserve release, merge, or deployment occurred.


## Disposable D1 source-lineage guard prototype — 2026-11-05 00:45Z

- Extended `scripts/test-http-rpc-security.mjs` with test-only `rpc_test_*` source fixtures and a D1 `BEFORE INSERT` guard. The fixture mirrors the relevant source fields only; it is not a production migration or production writer.
- The D1 trigger validates Referral source family/ID, beneficiary, TAHAWY amount, source minor amount, currency, and `held` state. For Association it validates the TAHAWY reward identity/merchant/amount/currency/held state and exact linked pool projection by allocation, order, merchant, and currency, with exact minor amount.
- Positive D1 cases accept exact Referral and Association source linkage. Negative cases reject a mismatched Referral beneficiary and a broken Association allocation join. The test checks the explicit source-guard error text and confirms the rejected rows were not inserted.
- The fixture deliberately does not add or infer a precision release ID. It cannot establish source-time minor-digit provenance; the runtime-`Intl` claim precision gap remains open. It also does not establish a production partial-compensation API, source status transition, append+transition atomicity, hosted D1 concurrency, or payout behavior.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `f0b94c6b028aacd149a3f9adaf46cd05d127f912`. This configured branch job includes `bun run test:http-rpc-security` after Worker build, as well as the repository's unit suite. This result applies to this exact head only.
- No production table, migration, API handler, entitlement, claim, financial status, payout, merge, or deployment was changed.


## Expanded D1 TAHAWY source-context rejection matrix — 2026-11-05 00:46Z

- Expanded the disposable local-D1 source-lineage test matrix beyond beneficiary and Association allocation-link mismatches. Positive cases continue to accept exact Referral and Association source context.
- New negative cases verify rejection of: Referral TAHAWY amount mismatch; Referral source minor-unit amount mismatch; Referral currency mismatch; Referral source status other than `held`; Association pool minor-unit amount mismatch; and Association source/pool currency mismatch. Existing cases still reject a wrong Referral beneficiary and a broken Association allocation link.
- Rejections are required to include the exact test-only source-guard error message, so an unrelated SQL failure cannot satisfy the assertion. A final readback confirms rejected rows were not inserted.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `b3117d47301ce810de69a55b30c95f8dac77cebe`. The configured job runs `bun run test`, `bun run test:d1:local`, and on this branch `bun run test:http-rpc-security` after Worker build/transport checks. This verifies the disposable D1 fixture on the exact head, not hosted D1 concurrency or production writer semantics.
- Precision provenance remains unimplemented: fixtures do not invent a currency-definition release ID or source-time minor-digit snapshot. The current claim handler's runtime-`Intl` fallback for legacy unknown sources remains a separately documented production blocker. No production schema, handler, entitlement, claim, payout, merge, or deployment changed.


## Immutable currency-tuple D1 prototype — 2026-11-05 00:49Z

- Added a disposable local-D1 design prototype using only `rpc_test_*` tables. It models a supported server definition, nullable legacy product precision, product→order→allocation propagation, and immutable order/allocation financial snapshots.
- Positive path: `EGP / 2 / egp-v1` is accepted at product creation and copied exactly to the order and allocation. Readback verifies the same tuple at all three levels.
- Negative paths: an unsupported EGP exponent is rejected at product insertion; an order from a legacy product with unknown precision is rejected; an order with a different definition version is rejected; an allocation with a different exponent is rejected; and attempts to mutate order or allocation financial snapshot fields are rejected.
- This is a D1 trigger/SQL semantics prototype only. It is not a production migration, does not prove the current production writers propagate the tuple, and does not activate a registry or enable any currency beyond the existing EGP policy. The legacy product row remains NULL and readable; only creation of a new precision-dependent order from it is blocked in the prototype.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `bf9e7d8cc2f3deab2b34360466c4755fb1d2f125`. This branch's job runs the full test suite, local D1 migration smoke test, Worker build/transport checks, and `bun run test:http-rpc-security`. The result validates the test harness on this exact head, not production migration semantics.
- No production schema, writer, handler, product/order, allocation, currency definition, historical record, payout, merge, or deployment changed. PR #72 remains Draft and unmerged.


## Currency-definition D1 prototype guard hardening — 2026-11-05 00:50Z

- Tightened the disposable `rpc_test_*` prototype so the product precision trigger now requires a valid supported tuple on every new product insert. The legacy NULL product is seeded before that trigger is installed, representing a pre-existing legacy row rather than allowing new unknown-precision products.
- Added test-only immutability guards for currency-definition rows (update/delete) and negative cases for new product insertion without a tuple, definition mutation, and allocation definition-version mismatch. Existing positive product→order→allocation readback and legacy-order rejection remain.
- CircleCI `ci/circleci: verify` is **success** on exact PR #72 head `7fa05530d5bcd4da7203426e206291cc876dbf2e`. This branch job includes the full unit suite, local D1 migration smoke test, Worker build/transport checks, and `bun run test:http-rpc-security`. It validates the disposable test harness on this exact head only.
- The prototype remains isolated from production tables and writers. It does not implement the production EGP registry, product/order/allocation snapshot propagation, descendant propagation, claim precision gate, or SIX raw source artifact verification. No production schema, product, order, allocation, historical row, entitlement, payout, merge, or deployment changed.
