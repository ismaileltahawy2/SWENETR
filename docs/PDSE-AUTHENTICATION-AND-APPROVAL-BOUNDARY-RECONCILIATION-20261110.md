# PDSE Authentication and Approval Boundary Reconciliation

**Date:** 2026-11-10  
**Status:** Static architecture reconciliation / documentation only  
**Scope:** Reconcile the owner-approved reversal policy, existing application actor checks, database guardrails, and the proposed authenticated approval-evidence contract.

## 1. Core finding: four separate control planes

These controls solve different problems and must not be substituted for one another.

| Control plane | Question answered | Evidence currently available | What it does not prove |
|---|---|---|---|
| Request authentication | Who is making this API request now? | Existing handlers resolve a server-side session and derive actor identity; selected actions also check role, ownership, or beneficiary identity | Owner approval of a specific financial change; permission to execute a reversal |
| Business authorization | Is this authenticated actor allowed to perform this specific business action? | Merchant/order ownership for fulfillment and referral settlement; beneficiary ownership for TAHAWY claim choice; configured-owner checks for owner-only endpoints | Cryptographic approval of a manifest or reversal payload; universal authorization for all writer families |
| Approval decision | Did the authorized owner/reviewer approve this exact request and scope? | Owner-approved reversal policy is an approved design contract; the PDSE manifest currently carries only declarative approval claims | A complete persisted, authenticated, payload-bound approval event is not evidenced in the inspected PDSE analyzer |
| Database integrity | Can invalid state transitions, identity replacement, or inconsistent rows be blocked below the API? | Family-specific SQL triggers, unique/FK constraints, append-only and no-REPLACE protections | Human identity, role, consent, owner approval, or permission to initiate a protected write |

**Conclusion:** a valid session is not an approval; an approval is not a business authorization; a database trigger is not an identity provider; and a signed approval envelope alone would not authenticate the API caller at execution time.

## 2. Reconciliation with the owner-approved reversal policy

The policy in `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md` is already approved as a governance/design decision (2026-11-09). It establishes requester, owner/delegated approver, accounting executor, and independent auditor responsibilities; forbids incompatible duties for one reversal; requires exact canonical-payload approval before execution; requires server-derived actor identity; and preserves source-family gates.

The new PDSE authenticated approval-evidence document is a **proposed technical mechanism**, not a replacement or amendment to that approved policy. It does not reopen the approved role decision, and it does not mean the policy is technically implemented. It proposes how a future system might prove the identity, scope, payload binding, validity and revocation of an approval event.

The referral reserve exception destination approved on 2026-11-09 remains a segregated owner-controlled liability ledger, not project revenue, Budget Surplus, referral reward, or spendable balance. This reconciliation does not authorize a writer to that destination.

## 3. Current actor contracts — narrow claims only

| Existing path | Current actor derivation/check | Authorization boundary |
|---|---|---|
| Fulfillment | Authenticated server session; merchant role; order selected and conditionally transitioned under authenticated merchant ID | Merchant may fulfill only their own eligible order |
| Referral settlement | Authenticated merchant session; settlement helper independently validates merchant role and exact order ownership | Merchant may settle only the eligible held referral reserve for their own fulfilled order |
| TAHAWY aggregation choice | Authenticated account; source entitlement loaded server-side; source beneficiary must equal actor; source held; order fulfilled | Beneficiary may choose only for their own held source entitlement |
| Owner Budget Surplus read | Configured owner identity and owner read capability check | Read-only owner data access |
| Owner project-share exception metadata | Configured owner identity, explicit confirmation phrase, reason, UUID idempotency key, rate limit, audit/readback | Policy metadata update only; not a ledger transfer or reallocation |
| Partial reversal | No general production reversal writer established by the reviewed trace | Remains blocked; no existing actor contract can be inherited without source-family policy |

These are path-specific facts from static inspection. They do not establish a repository-wide universal authorization layer. A configured owner ID check is also not, by itself, proof of a fresh cryptographic approval for each exact change.

## 4. Required runtime sequence if separately approved in the future

A protected operation would need to satisfy all of these independently:

1. Authenticate the current request and derive its principal from a trusted server-side session or service identity.
2. Resolve the source, beneficiary, ownership and complete lineage from the authoritative first-primary database session.
3. Evaluate business authorization for the exact actor, role, source family, resource, and requested action.
4. Load and verify a separate approval event bound to the exact canonical request payload, source revision, action and resource scope; verify issuer, signer, authority, validity, revocation and anti-replay state.
5. Enforce separation of duties between requester, approver, executor and independent auditor.
6. Revalidate source balances, pending consumption, currency provenance, family-specific compensation equation and policy version in the same serialized transaction boundary as the write.
7. Execute only the specifically approved family writer; append immutable audit evidence and read back the exact source/destination conservation result.
8. Fail closed on missing, stale, ambiguous, unavailable or contradictory evidence.

This sequence is an architecture target, not an implementation instruction or permission to enable execution.

## 5. Cross-plane threat cases

| Threat | Control that must reject it | Important non-substitute |
|---|---|---|
| Caller supplies another user's actor ID | Session-derived actor and source ownership check | Caller role field |
| Merchant attempts to approve own reversal | Separation-of-duties policy and distinct authenticated principal | Merchant session alone |
| Manifest says `owner_approved` without real approval | Authenticated, payload-bound approval evidence | Manifest enum or `approved_by` text |
| Approved payload changes after review | Digest/source-revision mismatch invalidates evidence | Approval status still reading approved |
| Approval is replayed for another branch, ledger or source | Exact resource/action scope and consumed nonce | Same user identity |
| Direct SQL bypass attempts forbidden state | Family-specific DB constraints/triggers and protected database boundary | API-only validation |
| Valid approval but stale source balance | Same-session source re-read, serialization, exact conservation and idempotency | Approval signature |
| DB trigger accepts row shape but wrong person initiated it | Application authentication/authorization and trusted service boundary | Trigger success |
| Executor alters approval evidence | Separate approval service/key custody and append-only evidence store | Executor's own audit log |

## 6. Remaining evidence gaps

- No repository-wide exhaustive inventory has yet proved every route and background/service writer is covered by the same identity contract.
- The reviewed reversal trace explicitly states that it does not inventory every possible writer outside its inspected files.
- The owner project-share exception endpoint is a policy-metadata writer, not a financial transfer; future control-plane inventory must keep that distinction.
- Database triggers and no-REPLACE guards have table-specific coverage. Their existence does not prove API actor authorization or hosted D1 concurrency.
- No authenticated approval service, signing key, verifier, revocation service, executor, or protected-write capability has been implemented by this reconciliation.
- Source-time currency-definition provenance, family-specific compensation completeness, and exact recovery/readback remain independent gates.

## 7. Acceptance evidence before any future implementation

Require a route-to-writer inventory with exact API entry, background trigger, authenticated principal source, role/capability predicate, source ownership predicate, database session identity, tables written, migration guards, audit evidence, replay behavior, and tests. Every writer must have an explicit classification; unknown entries remain blocked rather than inheriting a nearby endpoint's permissions.

Test cross-plane negative cases: forged actor, valid actor with wrong resource, unapproved payload, digest mismatch, revoked/expired approval, self-approval, replay, changed payload, stale source, direct-SQL bypass, audit persistence failure, and concurrent first-primary source consumption. Separate SQLite, Worker/D1, and hosted multi-isolate evidence.

## 8. Disposition

Documentation only. No code, schema, migration, API, credential, key, approval event, writer, financial record, reserve, payout, UI, merge, or deployment was changed or authorized. PDSE remains read-only with `execution_authorized=false` and `write_operations=false`.
