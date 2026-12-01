# PDSE Authenticated Approval Evidence Contract — Proposal

**Date:** 2026-11-10  
**Status:** Proposed design / not approved / not implemented  
**Scope:** Governance contract for any future execution-capable PDSE extension. This document does not authorize an executor, credential issuance, financial writes, migrations, settlement, payout, merge, or deployment.

## 1. Security invariant

A change manifest is untrusted declarative input. In particular, `approval.status=owner_approved`, `approved_by`, and `approved_at` are claims, not proof of identity, consent, or authority. No runtime component may treat these fields as an execution credential.

The current analyzer remains read-only. `execution_authorized=false` and `write_operations=false` remain unconditional. A valid approval-evidence record, if designed and approved later, would be necessary but not sufficient to enable execution.

## 2. Approval evidence envelope

A future approval service should issue an immutable, signed evidence envelope with at least:

| Field | Requirement |
|---|---|
| evidence_id | Globally unique, non-reusable event identifier |
| schema_version | Explicit version of the approval-evidence contract |
| issuer | Trusted approval-service identity and key identifier |
| subject | Authenticated principal ID; display name is metadata only |
| principal_authn | Authentication method, assurance level, and authentication event reference |
| authority_scope | Explicit permission proving the principal may approve this action and resource |
| action | Exact operation class being approved; no wildcard or implicit inheritance |
| resource_scope | Repository, branch, change ID, work package, and protected resource identifiers |
| manifest_digest | Cryptographic digest of the exact canonical manifest bytes reviewed |
| source_revision | Immutable source commit/tree reference reviewed |
| decision | Approve, reject, revoke, or supersede; never infer from a status string |
| rationale | Required reason for elevated-risk and sensitive-action approvals |
| issued_at / expires_at | Trusted UTC timestamps with bounded validity |
| nonce | Unique anti-replay value |
| signature | Signature over the canonical envelope, verifiable against a managed trust root |

The canonicalization algorithm, digest algorithm, signature algorithm, key lifecycle, and trust-root distribution must be specified and versioned before implementation. Do not invent or silently default cryptographic choices in application code.

## 3. Verification requirements

A verifier must fail closed unless all checks pass:

1. Signature validates against an active, trusted issuer key; unknown, expired, revoked, or retired keys fail.
2. Authenticated subject is resolved to a stable principal ID, and the principal's authority covers the exact action and resource scope.
3. Evidence binds to the exact manifest digest and source revision; any manifest, work-package, dependency, contract, or source change invalidates the approval and requires a new decision.
4. Evidence is within its validity window, has not been revoked or superseded, and its nonce/evidence ID has not been replayed.
5. Required independent reviewers are distinct principals from the requester and from one another where policy requires separation of duties.
6. Elevated risk (R3/R4), sensitive actions, and financial writers require separately scoped approvals; one broad approval cannot satisfy multiple gates by implication.
7. The policy version used to evaluate the evidence is recorded and remains auditable.
8. Verification failure, unavailable identity provider, unavailable revocation source, clock uncertainty, or incomplete audit persistence results in deny.

## 4. Separation of duties

- Requester, owner approver, risk reviewer, security reviewer, financial control approver, executor, and auditor are distinct role assignments, not free-form labels.
- Self-approval is prohibited for sensitive and financial operations.
- The executor (if separately approved and built) must not be able to mint or modify approval evidence.
- The approval service must not perform the approved operation.
- The audit writer must be append-only and independently protected from the executor.
- Emergency/break-glass paths are out of scope until separately specified, legally reviewed, and approved.

## 5. Lifecycle and invalidation

Proposed evidence states: `issued`, `verified`, `consumed`, `expired`, `revoked`, `superseded`, `verification_failed`. State transitions must be append-only events; no in-place rewriting of a prior approval.

Any change to the bound manifest digest, source revision, scope, risk tier, sensitive-action set, contract version, or work-package DAG invalidates the evidence. A previously consumed nonce cannot be reused. Revocation must be checked at the point of any future protected action, not only at approval time.

## 6. Audit record

Persist who requested, who authenticated, who approved, what exact bytes/revision were reviewed, what action/resource was scoped, which policy and keys were used, verification results, timestamps, expiry/revocation events, and any attempted replay. Audit records must not expose secrets or authentication tokens.

## 7. Required acceptance tests before any implementation proposal

- Invalid signature, unknown issuer, revoked key, expired key, and rotated key.
- Wrong principal, insufficient authority, self-approval, and reviewer collision.
- Digest mismatch after a one-byte manifest change and source-revision mismatch.
- Scope escalation (different branch, package, action, ledger, reserve, or payout).
- Expiry, revocation race, duplicate evidence ID, nonce replay, and concurrent consume.
- Missing identity provider, audit-store outage, clock skew, and partial verification.
- R3/R4 plus sensitive-action combined gates; distinct independent approvals.
- Negative tests proving manifest fields alone never authorize execution.
- Tamper-evident audit-chain verification and recovery.

## 8. Decisions still required

This proposal intentionally does not choose an identity provider, authentication assurance standard, cryptographic algorithm, signing-key custody model, revocation distribution mechanism, approval validity duration, legal basis, or emergency procedure. Each requires a separate owner decision and security/legal review.

## 9. Current disposition

**Documentation-only proposal.** No approval service, signing key, verifier, database table, API, credential, executor, or production integration exists as a result of this document. Current PDSE remains read-only and deny-by-default.


## Boundary reconciliation — 2026-11-10

See `docs/PDSE-AUTHENTICATION-AND-APPROVAL-BOUNDARY-RECONCILIATION-20261110.md` for the cross-plane distinction between request authentication, business authorization, approval evidence, and database integrity. The authenticated approval proposal does not replace the owner-approved reversal policy or existing server-side actor checks. It remains a proposed mechanism only; no universal authorization layer or repository-wide writer coverage is claimed.
