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


## Addendum — fault-injection CI execution gate (corrected)

The Worker harness sets `d1BatchFaultTestEnabled` only when `process.env.SWENETR_TEST_D1_BATCH_FAULT === "1"`. Both real D1 commit-then-throw scenarios, including the referral-settlement writer's second-batch fault, are inside that conditional block.

The checked-in `package.json` defines `test:http-rpc-security` as:

```sh
bun run build:cloudflare:fault-test && SWENETR_TEST_D1_BATCH_FAULT=1 node scripts/test-http-rpc-security.mjs
```

The checked-in `.circleci/config.yml` invokes `bun run test:http-rpc-security` on the financial branch, and `wrangler.http-rpc-test.jsonc` supplies the required local-only `SWENETR_TEST_FAULT_INJECTION=commit-then-throw-local-only` binding. Therefore the repository configuration does enable the fault-injection branch when the CircleCI Worker/RPC step reaches this script; the earlier interpretation that the variable was not set was incorrect.

Evidence still has two levels:
- **Configured:** confirmed by package script + CircleCI branch command + local-only Wrangler test config.
- **Executed on a particular SHA:** requires the exact CircleCI job log to show the script reached the fault case and emitted `SWENETR_TEST_D1_BATCH_COMMIT_THEN_THROW_SECOND`.

Do not rerun CI solely to establish this while the failure remains unexplained and the free-first constraint applies. The current failed job page was not accessible through the available read path, so its failed step and actual marker remain unverified.


## Addendum — isolated SQL fixture strategy for the two no-REPLACE tests

The focused tests can reuse the existing `fixture()` in `tests/referral-tree-path-contributions-migration.test.ts`, which already creates the merchant users, order, allocation, reserve, settlement header, and baseline evidence needed for valid foreign-key references.

For each test:
1. Set `PRAGMA recursive_triggers = OFF` before the conflicting insert.
2. Preserve the target table's exact `*_no_replace` trigger.
3. Isolate that trigger from unrelated business/source validation by dropping only the other `BEFORE INSERT` triggers attached to the target table (discover names from `sqlite_master`; never drop the no-REPLACE trigger). Keep table CHECK and UNIQUE constraints active.
4. Insert one valid baseline row using existing fixture IDs and valid JSON snapshots.
5. Attempt `INSERT OR REPLACE` with (a) the same primary ID and changed payload, and (b) a new ID colliding with the alternate logical identity.
6. Assert each attempt aborts with the no-REPLACE trigger's message and the original row projection remains unchanged.

Transaction Referral reward baseline can reference `path-allocation`, `path-order`, and the existing merchant users `subject-merchant` and `beneficiary`; use `status='held'`, currency EGP, and a valid JSON eligibility snapshot. The alternate collision is the same `(allocation_id, beneficiary_merchant_id)` with a new ID.

Route-role baseline can reference that reward plus `path-settlement`, `path-allocation`, and `path-order`. Use distinct source/receiver merchants, sequence 1, role `source`, and an evidence JSON object whose snapshot, chain, fulfillment, hop, sequence, role, and beneficiary fields exactly match the row. Its `path_identity` and `idempotency_key` must both equal the canonical JSON array `[reward_id, order_snapshot_id, hop_id, participant_role, beneficiary_merchant_id]`. The alternate collision can use a new ID but retain that canonical path identity.

This strategy tests the anti-REPLACE guards themselves without pretending to exercise full settlement attribution; the populated Worker lost-ack scenario remains a separate end-to-end fixture. No test source was changed as part of this documentation addendum.
