# PDSE Referral Settlement Lost-Acknowledgement Recovery Audit — 2026-11-11

## 1. Audit question

Does the production referral-reserve settlement path safely distinguish a committed D1 batch whose acknowledgement was lost from a failed/uncommitted batch, and what does the current test evidence actually cover?

## 2. Production identity and retry boundary

The inspected writer derives a stable settlement identity from the commission allocation:

- Settlement key: `referral-settlement:v1:<allocation_id>`.
- Settlement ID and reward, path, route-role, surplus, reclassification and audit IDs are deterministic hashes of allocation-scoped identities.
- The writer accepts only the allocation ID from the caller; amount, currency, beneficiaries, route facts and destination rows are rebuilt from verified persisted attribution and the fulfilled order.
- The authenticated settlement endpoint obtains `requireDb().withSession("first-primary")`, resolves the current user on that session, and passes the same session handle to `settleHeldReferralReserve`.
- The fulfillment handler also obtains a first-primary session before its order/commission checks and calls the same writer with that handle.

This is allocation-scoped settlement idempotency, not request-key idempotency. A second request for the same allocation is expected to recover the same settlement, not create another one.

## 3. Commit-then-lost-ack behavior

The production writer uses `executeD1BatchWithReadback`:

1. Attempt the atomic D1 batch.
2. If the batch promise rejects, attempt the readback anyway; rejection alone is not treated as proof of rollback.
3. The writer's `exactReadback` checks the committed settlement header and timestamp, complete expected row sets for reserve reclassifications, Referral Tree rewards, path contributions, Transaction Referral rewards, route-role evidence and Budget Surplus, the audit event, reserve balance state, and the minor-unit referral conservation/path-to-beneficiary totals.
4. If that full readback succeeds, the writer returns a successful repeated/recovered result. If it cannot prove the complete persisted state, it returns `settlement_unverified`; the caller reports the referral settlement as pending/held.
5. A later retry finds the existing allocation-scoped settlement and repeats exact readback instead of attempting a second destination batch.

The writer's readback is a strong bounded minor-unit settlement proof for the inspected allocation. It is not the allocation-scoped four-component TAHAWY reconciliation contract: TAHAWY beneficiary destinations, TAHAWY surplus and explicit held residuals are not part of these readback queries or equations.

## 4. Test coverage and its limit

The SQLite writer test suite contains explicit cases for:
- same-allocation replay;
- concurrent same-allocation attempts;
- full rollback when the final audit insert fails;
- commit followed by a simulated lost D1 batch acknowledgement;
- ownership/role rejection;
- rollback when a reward insert fails;
- merchant-only vertical ancestry with customer ancestry excluded.

The lost-ack test's fixture is specifically the **unattributed** allocation case: it produces no Tree or Transaction Referral beneficiary rewards and no path/route-role evidence; its destination is a Budget Surplus row. It checks the committed header, one settlement, one audit and stable reclassification/audit counts after a subsequent retry. It therefore does not directly exercise commit-then-lost-ack recovery with a populated beneficiary/path evidence set.

The separate vertical-reward test does exercise a populated Tree reward and path-contribution row, but it does not inject a lost acknowledgement. The inspected writer fixture also returns zero Transaction Referral rewards; no writer-level lost-ack test covers a populated horizontal route and its route-role evidence.

Accordingly, the source implementation's exact readback includes these row families, but the specific fault-injection test does not prove the lost-ack branch with populated Tree paths or Transaction Referral route roles. The current tests are SQLite adapter tests, not hosted D1 multi-isolate/session tests.

## 5. Required acceptance additions

Before treating the recovery path as fully accepted, add focused tests (after the relevant financial contracts are frozen) for:

1. Commit-then-lost-ack with at least one merchant Tree beneficiary and multiple path-contribution rows; assert exact row identities/counts and no duplication after retry.
2. Commit-then-lost-ack with a populated horizontal Transaction Referral route, all route-role evidence and the terminal-hop/target semantics already approved for the minor-unit writer.
3. Corrupt or incomplete readback for each destination family; recovery must remain unverified/held and must not claim success.
4. Duplicate, missing, wrong-allocation and wrong-settlement evidence rows; exact readback must fail closed.
5. Hosted D1 first-primary behavior under concurrent requests and acknowledgement loss, separately from SQLite adapter coverage.
6. Independent TAHAWY destination reconciliation only after the allocation/component/provenance/held-residual contract and component policies are approved; minor-unit recovery success must never imply TAHAWY settlement success.

## 6. Disposition

- **Current code:** implements allocation-scoped idempotency and commit-then-lost-ack readback recovery for the minor-unit referral settlement path.
- **Current test status:** SQLite fault-injection covers the lost-ack branch only for the no-beneficiary/Surplus fixture; populated Tree and Transaction Referral evidence are not fault-injected in that branch.
- **Financial status:** destinations remain held. This settlement writer does not release reserves or pay beneficiaries.
- **Implementation:** no new writer, schema, migration, payout, reserve release, reversal or policy change is authorized by this audit.
- **Next step:** add the narrowly scoped fault-injection cases only after the applicable contracts are frozen and separately approved; retain the hosted D1 acceptance gate.

## 7. Evidence boundary

Static inspection of `src/lib/commerce/referral-settlement-writer.ts`, `src/lib/commerce/d1-batch-readback.ts`, `src/lib/api/commerce.functions.ts`, `src/lib/commerce/referral-settlement-atomic-batch.ts`, and `tests/referral-settlement-writer-sqlite.test.ts` on PR #74 head `9dceb3f04cbfa69db3b1a44e12e949b202800b6d`. The writer, helper, API and test source were read; no test suite was executed in this audit. CircleCI `ci/circleci: verify` was observed successful on that exact pre-audit head.

No runtime source, schema, migration, test, financial row, reserve, entitlement, TAHAWY balance, UI, merge or deployment was changed by this audit.


## 8. Addendum — real Worker/local-D1 fault injection found in the existing harness

A second-pass inspection of `scripts/test-http-rpc-security.mjs` and `.circleci/config.yml` refined the test boundary above:

- The Worker/RPC harness does contain a distinct test-only fault injection targeting the **second D1 batch in one fulfillment request**: fulfillment commits first, then the referral-settlement writer's own batch commits and its acknowledgement is forced to throw. The test checks the injected-fault log marker, reads back one fulfilled order/allocation/settlement/audit, checks referral reserve gross=consumed and pending=0, checks minor-unit destination sum equals gross, then replays fulfillment and asserts the durable aggregate state is unchanged.
- This is stronger than the SQLite-only description in the initial audit: it exercises the built Worker RPC path and a disposable local D1 binding, with an injected post-commit acknowledgement fault at the referral writer boundary.
- The fixture is still an unattributed/no-beneficiary settlement. The readback SQL sums Tree rewards, Transaction Referral rewards and referral Budget Surplus, but does not assert populated beneficiary/path/route-role rows. It therefore does not close the populated-beneficiary lost-ack gap identified above.
- A separate Worker test exercises populated merchant registration ancestry/path evidence, but does not combine that fixture with the referral-writer second-batch lost-ack injection.
- The harness uses Wrangler `--local` and a temporary persistence directory. This is real Worker/local-D1 integration evidence, **not hosted Cloudflare D1 or production evidence**.
- The CircleCI branch filter includes the financial feature branch `fix/partial-reversal-on-referral-settlement-stack-20261104`, but not the documentation branch `docs/parallel-development-engine-20261110`. Thus a green CircleCI result on the current docs branch does not by itself prove that the Worker/RPC integration job ran for that docs commit. The configured base/feature branch's own exact-head CI evidence must be checked separately when evaluating that suite.

### Corrected disposition

The referral settlement lost-ack path is covered at three distinct levels: (1) FakeSession atomic-batch orchestration tests, (2) SQLite D1-adapter writer tests, and (3) a Worker/RPC + disposable local-D1 second-batch commit-then-throw test. The remaining concrete gap is not absence of Worker-level coverage; it is lack of a Worker/local-D1 lost-ack fixture with populated beneficiary/path and Transaction Referral route-role destination evidence, plus lack of hosted D1 verification. The previous statement that the explicit lost-ack evidence was only SQLite adapter coverage is superseded by this addendum.

No tests were executed in this addendum. No runtime source, schema, migration, test, financial row, reserve, entitlement, TAHAWY balance, UI, merge or deployment was changed.
