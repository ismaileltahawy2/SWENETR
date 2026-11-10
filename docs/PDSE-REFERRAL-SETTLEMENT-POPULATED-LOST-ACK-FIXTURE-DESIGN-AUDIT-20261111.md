# PDSE — Referral settlement populated lost-ack fixture design audit

Date: 2026-11-11  
Scope: static inspection of the financial branch head `ecf899708af53f78ceb8d01b1d982aa6977102fe`; documentation-only update on the PDSE documentation branch.

## Finding

The Worker harness has a genuine second-D1-batch commit-then-throw case for the referral-settlement writer. It is distinct from (a) the fulfillment allocation batch fault and (b) a proxy that discards the caller-facing HTTP response after the Worker returns.

The existing settlement-writer lost-ack case verifies one fulfilled allocation, one committed settlement, one audit event, reserve gross/consumed/pending conservation, aggregate minor-unit destination conservation, and same-order replay stability. However, it does not assert a populated beneficiary/path/route-role row set. The earlier exact-readback audit and harness review classify this as the unattributed/no-beneficiary lost-ack fixture; the populated registration and horizontal route cases are exercised elsewhere, but not under this second-batch commit-then-throw injection.

The combined A→B→C Worker fixture is not a substitute: it currently tests an injected final-commit rollback followed by a successful retry, and its assertions encode stale customer-ancestry and terminal-receiver expectations already documented in the Worker path-kind audit. It is not a committed settlement whose acknowledgement is lost after the batch.

## Existing no-REPLACE test-coverage gaps reconfirmed

- Migration 0162 installs `trg_transaction_referral_route_participants_no_replace` over ID, path identity, idempotency key, and reward/snapshot/hop/role identity. The bounded focused test inventory did not find an explicit `INSERT OR REPLACE` regression for this table with `PRAGMA recursive_triggers = OFF`.
- Migration 0164 installs `trg_transaction_referral_rewards_no_replace` over ID and allocation/beneficiary identity. The bounded focused test inventory did not find an explicit `INSERT OR REPLACE` regression for this table with `PRAGMA recursive_triggers = OFF`.
- These are test-coverage gaps, not missing production guards. Do not modify or weaken the existing triggers.

## Proposed isolated test-only fixture

Add a dedicated second-batch Worker/local-D1 lost-ack scenario using an allocation whose verified source data produces both:
1. At least one eligible merchant Tree beneficiary with a non-empty merchant ancestry path and corresponding aggregate Tree reward plus path-contribution row(s).
2. A populated horizontal A→B→C route where A and B are eligible source merchants, C is receiver-only terminal evidence, and route-role rows represent A/source, B/receiver, B/source. Do not create a reward for C.

The fixture must be seeded before fulfillment using the same authoritative order, verified ancestry, stockout chain/hops, fulfilled-route evidence, allocation, and reserve relationships consumed by the production resolver. It must not inject customer ancestry as a merchant entitlement and must not rewrite the current beneficiary policy.

Inject `commit-then-throw-at:2` for that request so the fulfillment batch commits first and the referral-settlement batch commits but loses its acknowledgement. Verify from a fresh local-D1 read:
- exactly one settlement header and one settlement audit event;
- exact expected reclassification rows and complete beneficiary, Tree-path, Transaction Referral, route-role, and Budget Surplus row sets;
- A/B rewards and route roles as above, with no C beneficiary reward and no customer-kind Tree path;
- reserve gross = consumed, pending = 0;
- Tree path sum = Tree reward sum;
- Tree rewards + Transaction Referral rewards + referral Budget Surplus = allocation referral share;
- a same-order replay returns idempotent success and leaves every selected row identity and value unchanged.

Keep this as a test-harness change on the financial feature branch, after rechecking PR #72 head and review state. Do not add it to the documentation branch, and do not alter production settlement code, migrations, attribution rules, financial policy, or ledgers.

## Separate migration regression tests

For 0162, seed one valid route-role row and attempt `INSERT OR REPLACE` twice with recursive triggers disabled: once colliding on the primary ID while changing payload, and once using a different ID but colliding on `path_identity` or `idempotency_key`. Assert the guard aborts and the original row remains byte-for-byte unchanged.

For 0164, seed one valid Transaction Referral reward and attempt `INSERT OR REPLACE` twice with recursive triggers disabled: once colliding on ID while changing amount/status, and once using a different ID but colliding on allocation/beneficiary identity. Assert the guard aborts and the original row remains unchanged.

These focused tests should be added only to the financial branch after branch/review checks. They should not require a new production migration.

## Evidence and non-claims

- Inspected `scripts/test-http-rpc-security.mjs`, `src/lib/commerce/referral-settlement-writer.ts`, `migrations/0162_transaction_referral_route_participants_no_replace.sql`, `migrations/0164_financial_ledgers_no_replace.sql`, and focused migration/route-role tests.
- Confirmed the writer's exact readback already includes both Transaction Referral reward rows and route-role rows; the identified gap is populated fixture coverage under commit-then-throw, not absence of readback fields.
- The two no-REPLACE triggers exist in production migrations; this audit found no explicit focused regression tests for those two exact table guards in the bounded test inventory.
- Static inspection only. No tests were executed. No financial-branch file, test, migration, runtime writer, policy, reserve, ledger, entitlement, payout, production data, merge, or deployment changed. No hosted Cloudflare D1 result is claimed.


## Addendum — exact current Worker fixture preconditions

The current second-batch lost-ack order is pre-seeded in `scripts/test-http-rpc-security.mjs` as `rpc-order-settlement-ack-loss` against the ordinary `rpc-product-fulfill` owned by merchant A. Its fixture row has no `customer_user_id`, no referral code, and no route snapshot. The fault is correctly injected at D1 batch 2 and the test verifies one settlement/audit plus reserve and aggregate minor-unit conservation, but this seed explains why it does not exercise populated attribution or child evidence.

The same harness separately creates a real A→B route and an order terminating at B. That route-order scenario is not currently wired to the second-batch lost-ack order; it also does not by itself establish the complete A→B→C case or a populated merchant registration ancestry for the same allocation. The existing SQLite attribution test has a populated A→B→C seed, but that is not a Worker/local-D1 fault-injection execution.

A safe follow-on fixture therefore needs its own dedicated order and deterministic IDs, rather than reusing the existing lost-ack or route-order fixtures. Before the second-batch fault, it must establish:
- a verified merchant-only ancestry edge for an eligible source merchant, attached to the actual order's merchant attribution path;
- a two-hop stockout chain and exact order snapshot ending at C, with fulfillment evidence for that snapshot;
- fulfilled order/allocation/reserve identity for the same order;
- the writer-resolved expected cohort A/B only, and the expected C receiver-only role;
- sufficient non-zero referral component allocation so Tree and Transaction Referral destinations are both populated, with any integer remainder accounted by the existing planner.

The test should query and assert the source evidence before fault injection, then query all child ledgers after the second-batch lost acknowledgement. This prevents a fixture that silently degrades to a no-beneficiary settlement from passing only aggregate conservation checks.

## PR review boundary

At the time of this addendum, PR #72 remained open on head `ecf899708af53f78ceb8d01b1d982aa6977102fe`, had no submitted reviews or inline review threads, and its base was `feat/automatic-referral-settlement-after-fulfillment-20261103`. The changed base is recorded as a branch-context fact; no assumption is made that earlier base-branch notes remain current. No financial-branch edit is made by this documentation addendum.


## Addendum — fault-injection CI execution is environment-gated

The Worker harness sets `d1BatchFaultTestEnabled` only when `process.env.SWENETR_TEST_D1_BATCH_FAULT === "1"`. Both real D1 commit-then-throw scenarios, including the referral-settlement writer's second-batch fault, are inside that conditional block. When the variable is absent, those fault-injection scenarios are skipped while the rest of `test-http-rpc-security` can still run.

The checked-in `.circleci/config.yml` invokes `bun run test:http-rpc-security` on the financial branch, but it does not declare `SWENETR_TEST_D1_BATCH_FAULT=1` in the job environment. CircleCI project-level environment variables may still supply it; those external settings are not visible in repository source evidence. Consequently:
- the repository configuration proves the Worker/RPC test command is scheduled for the financial branch;
- it does not prove the commit-then-throw branches execute in that CI job;
- a green CI status alone cannot be treated as evidence that either fault-injection scenario ran unless the job log confirms the environment gate and the corresponding `SWENETR_TEST_D1_BATCH_COMMIT_THEN_THROW_SECOND` marker.

The safe verification action is to inspect the exact CircleCI job log for the current financial-branch SHA and confirm both the environment gate and marker. Do not change the workflow to force-enable fault injection without first checking the intended CI cost/isolation boundary and owner approval. The current failed job page was not accessible through the available read path, so its failed step and environment remain unverified.
