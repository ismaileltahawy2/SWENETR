# SWENETR — Effect Adapter and Outcome Reconciliation Contract
**Date:** 2026-11-15  
**Status:** Architecture contract draft; not an enabled execution path  
**Scope:** Agent effect adapters, idempotent external invocation, independent postcondition verification, and ambiguous-outcome reconciliation.

## 1. Purpose and safety boundary

The execution-attempt ledger and lease-fenced start transition establish that one attempt has been claimed. They do not prove that an external operation occurred. This contract defines the boundary that must exist before any adapter can be connected.

The current system remains fail-closed:
- No adapter is registered as executable by default.
- No network, payment, commerce, email, browser, or third-party side effect is invoked by this contract.
- An execution attempt is never repeated merely because a response was lost, a worker restarted, or a lease expired.
- `outcome_unknown` is a quarantine state, not a retryable failure.
- A database status change alone is not proof of an external outcome.

## 2. Adapter identity and immutable binding

Every adapter implementation must be registered by an immutable tuple:
- `adapter_id` and `adapter_version`;
- capability ID and exact operation;
- accepted input schema ID/version;
- accepted result schema ID/version;
- effect class and approval class;
- declared idempotency semantics;
- declared lookup/readback capability;
- bounded timeout and maximum response size;
- code/build digest and activation status.

An effect intent must bind to the exact adapter tuple before approval. Adapter selection must not be inferred from an untrusted payload field or changed after approval. A version change creates a new adapter identity/version and requires a newly prepared effect and any required approval.

## 3. Invocation contract

The adapter boundary accepts only a server-created execution context containing:
- the immutable effect ID and descriptor digest;
- the unique attempt ID;
- the workload identity and current lease ID/generation;
- the approved adapter ID/version;
- the external idempotency key derived from the attempt ID (not from caller-controlled arbitrary text);
- the validated, schema-versioned payload.

Before invocation, the gateway must revalidate the live lease, workload, agent, grant, capability, policy decision, approval and revocation state. It must verify the effect and payload digests again. The adapter must not receive database credentials, raw D1 bindings, approval-management credentials, or general-purpose secrets.

The adapter API must be narrow and operation-specific. No generic URL fetch, arbitrary SQL, shell, filesystem, browser automation, or unrestricted tool dispatch is permitted through this interface.

## 4. External idempotency

For operations whose provider supports idempotency, the gateway sends a stable key derived from the immutable attempt ID. The key must remain identical across transport retries performed inside the same adapter invocation. A new attempt ID is never created for the same effect.

Provider idempotency retention must be documented and must cover the maximum reconciliation window. If the provider's idempotency guarantee is weaker than the platform's required safety window, the adapter is not eligible for automatic invocation.

For providers without reliable idempotency, the adapter must implement a provider-side unique reference or an authoritative preflight/readback protocol that prevents duplicate effects. If neither exists, the operation is not executable.

A timeout, connection reset, malformed response, worker termination, or uncertain provider response is classified as `outcome_unknown`. It must not trigger a second invocation.

## 5. Result envelope

An adapter may return only a bounded, schema-validated envelope:
- attempt ID and effect descriptor digest;
- adapter ID/version and provider name;
- provider operation/reference ID, if available;
- provider response classification;
- provider timestamp and response digest;
- a non-sensitive diagnostic code.

Raw credentials, payment details, personal data not required for reconciliation, and unbounded provider response bodies must not be persisted in the audit ledger.

The adapter's response is evidence supplied by the same execution path; it is not independent proof that the intended business postcondition holds.

## 6. Independent postcondition verification

A separate verifier, not the invoking adapter, must query an authoritative source of truth and evaluate a deterministic postcondition tied to the exact effect descriptor. Examples include:
- exact order/payment/transfer reference and amount/currency;
- exact inventory reservation or release record;
- exact merchant/order state transition;
- exact external object identifier and expected immutable attributes.

The verifier must return one of:
- `confirmed_applied`: authoritative evidence proves the complete intended postcondition;
- `confirmed_not_applied`: authoritative evidence proves the operation did not occur and cannot still complete later;
- `inconclusive`: evidence is missing, stale, conflicting, or insufficient.

Only `confirmed_applied` may advance the attempt/effect to `committed`. `confirmed_not_applied` does not authorize an automatic second attempt; it creates a separately reviewed recovery decision. `inconclusive` remains quarantined as `outcome_unknown`.

Verifier identity, source, query scope, observation time, evidence digest, and verifier version must be persisted. A verifier must not trust only the adapter's success flag or response body.

## 7. Atomic commit boundary

The commit service must re-check, in one atomic database boundary:
1. exact attempt/effect/payload digests and unique attempt binding;
2. current allowed terminal transition;
3. verifier result = `confirmed_applied`;
4. verifier evidence is bound to the same attempt and effect;
5. external reference is non-empty and unique within the provider/operation scope;
6. no prior commit or conflicting terminal evidence exists.

The same transaction writes the immutable verification evidence, transitions the attempt and effect to `committed`, and appends an audit event. Any partial failure leaves the effect uncommitted and requires readback; it must never cause a second external invocation.

## 8. Outcome-unknown reconciliation

A reconciliation worker may perform read-only provider queries only. It must:
- authenticate through a dedicated server-owned recovery identity;
- use an allowlisted verifier for the exact adapter/version;
- query by the immutable provider idempotency key/reference and exact effect attributes;
- reject mismatched amount, currency, tenant, resource, operation, or descriptor digest;
- persist every observation as append-only evidence;
- never call the mutating adapter method.

If evidence proves application, the commit service may be invoked. If evidence proves non-application, the effect remains held pending an explicit authorized recovery decision. If evidence is inconclusive, it stays quarantined and may be rechecked under a bounded schedule. Rechecks are read-only and do not count as a new execution attempt.

## 9. Approval and human intervention

Approval authorizes only the exact immutable effect descriptor, adapter version, resource, operation, policy version, and bounded time window. Any change to those fields invalidates the approval.

A reviewer cannot approve their own requested effect. Revocation before invocation blocks execution. Revocation after invocation cannot erase the external side effect; it triggers quarantine and read-only reconciliation.

No owner or reviewer UI may label an effect "completed" based solely on adapter response. It must display the independent verifier state and evidence reference.

## 10. Required test matrix before adapter activation

- Duplicate requests with same and different idempotency keys.
- Concurrent invocation attempts for one effect.
- Lease expiry/revocation immediately before invocation.
- Worker crash before request, during request, after provider commit, and before local response persistence.
- Provider timeout with later authoritative readback.
- Provider idempotency-key retention expiry.
- Provider duplicate/conflicting references.
- Adapter response success while postcondition is absent.
- Adapter response failure while postcondition is present.
- Stale, cross-tenant, wrong-currency, wrong-amount and wrong-resource readback.
- Verifier outage, malformed evidence, replayed evidence and verifier version change.
- Atomic commit race and duplicate commit.
- Approval revocation and reviewer-grant revocation at each boundary.
- Migration compatibility on an isolated populated D1 database.
- Worker/D1 integration and authenticated route tests.

Each test must assert that no ambiguous outcome can cause a second mutating invocation and that only independently verified postconditions can reach `committed`.

## 11. Activation gate

An adapter remains disabled until all of the following are reviewed and evidenced:
- immutable adapter registry and code digest;
- secure secret resolution and least-privilege credentials;
- authenticated invocation and recovery routes;
- provider idempotency guarantee or equivalent duplicate prevention;
- independent readback verifier;
- atomic evidence-backed commit service;
- complete failure/concurrency test matrix;
- isolated D1 migration and Worker integration verification;
- explicit owner approval for the exact adapter and operation.

This document defines a future contract. It does not activate an adapter, authorize a transaction, or approve production deployment.

## 12. Current implementation review findings (2026-11-15)

The existing one-shot execution start and conservative recovery services are scaffolding only. Source review identified these integration blockers:
- The recovery principal currently has a structural `authenticated: true` flag and identity string, but no production server-owned credential resolver or route is wired. A caller must not manufacture this object from request data. Do not expose the recovery service until its caller derives the principal from a verified service identity.
- Recovery currently transitions to `outcome_unknown`; it does not perform provider readback or independently verify an outcome.
- The attempt schema permits a `committed` terminal state, but there is no evidence-backed verifier/commit service yet. No code may write that state until the atomic verification boundary in this contract exists.
- The current recovery test uses a test-created principal and SQLite adapter. It does not establish production identity authentication, Cloudflare D1 semantics, or Worker scheduling.

These are explicit blockers, not completed capabilities.

## 12. Trusted verifier registry and scope gate — 2026-11-15

Migration 0202 adds a version-pinned verifier registry and exact-scope grants. Evidence insertion now requires:
- an active verifier implementation/version registered for the declared source system;
- a verifier configured for authoritative read-only verification;
- an active, bounded grant for the exact tenant, resource type, resource ID, operation, and effect type;
- the verifier grant to cover both the observation and evidence creation timestamps;
- a verifier identity distinct from the execution workload identity;
- the evidence to remain bound to the exact attempt, effect, payload digests and source system.

Verifier implementation identity and grant scope are immutable. Registry lifecycle can be suspended or retired; verifier grants can only be revoked. Wildcard tenant/resource grants are rejected.

**Important trust limitation:** this is a database registration and scope gate, not process authentication. The schema cannot prove that a caller is genuinely the registered verifier or that its claimed provider readback is truthful. A dedicated server-only verifier identity resolver, secret-backed credential binding, provider-specific read-only query implementation, canonical postcondition evaluator, and authenticated evidence-writing service remain mandatory. No verifier is provisioned or activated for production, and no provider is queried by this migration.

Verifier lifecycle hardening: new verifier versions must be inserted as `draft`; direct insertion as `active` is rejected. Activation is a separate lifecycle transition. Evidence insertion also rejects a verifier ID matching either the execution workload ID or its registered agent ID. These are database guardrails only; trusted owner activation and verifier process authentication still require server-side authority.

## 13. Server-side verifier bearer authentication — 2026-11-15

Migration 0203 adds a versioned verifier credential binding containing issuer, audience, secret reference, credential version, validity window and revocation state. Secret material is not stored in D1. The server-only `verifyAgentVerifierBearerCredential` service validates HS256 token structure and signature using an injected secret resolver, then reloads the current verifier version, credential, exact grant, execution attempt, effect, tenant and executing workload from D1.

The token is bound to one attempt ID, effect ID, effect digest, payload digest and verifier grant. The resolver receives only the credential reference read from the trusted registry row. Authentication fails closed for stale/revoked credentials or grants, expired authority, mismatched digests/scope, unavailable secret resolution, and verifier identity equal to the executing workload or agent.

The service is a reusable authentication primitive only. No token issuer/provisioning endpoint, owner-authorized credential lifecycle API, production secret-store adapter, provider query, postcondition evaluator or evidence-writing endpoint is connected. The injected resolver must be supplied only by trusted server configuration; it must never be built from request data. No verifier credential has been provisioned in production, and migration 0203 has not been applied to production D1.

## 14. Independence-domain enforcement — 2026-11-15

Verifier authentication now also compares the registered verifier `independence_domain` with the executing agent's registered `domain_key`; matching domains are rejected before the secret is resolved. Migration 0204 adds the same separation check at the immutable evidence-insert boundary, so a database evidence write cannot pass merely because verifier and workload IDs differ. The independent domain is a declared governance boundary, not cryptographic proof of organizational independence; the owner must review the domain assignment and verifier implementation before activation.

## 15. Verifier credential rotation and scoped issuance — 2026-11-15

Migration 0205 changes the verifier credential key from one credential per verifier implementation version to a monotonically increasing credential version. Old credential rows remain retained and independently suspendable/revocable. A database trigger requires the next sequential version, an active read-only verifier implementation and a bounded credential lifetime. The migration preserves existing 0203 credential rows as version 1.

The server-only `provisionAgentVerifierCredential` primitive now issues a short-lived HS256 bearer token bound to one exact verifier grant, execution attempt, effect ID, and immutable effect/payload digests. It re-reads the current registry, grant, tenant/resource scope, attempt/effect state, and executor trust domain before generating a secret. Secret bytes are written only through an injected secret-store interface; D1 stores only the opaque reference and metadata. The primitive records an audit event and attempts secret cleanup if persistence fails.

This is not yet an owner-facing or production-enabled provisioning path. The caller must authenticate the owner independently and supply a server-owned secret-store implementation. No such secret-store binding is currently configured in the Trade app bindings, so no API route is wired and no production credential is issued. The bearer token is returned once by the primitive and must be delivered over a secure, non-logged channel before any future integration.

Credential lifecycle is now versioned and supports rotation without changing verifier implementation identity. The server-side provisioning primitive creates one credential for one exact live attempt and grant; it rejects a started attempt unless the workload and agent remain active and the exact lease generation is still current, unexpired and unreleased. A verifier used for `outcome_unknown` reconciliation may authenticate after the executor lease has expired, but still requires its own active credential and exact active verifier grant. The revocation primitive first makes the D1 credential unusable, appends an audit event, and then attempts secret deletion; a deletion failure leaves the credential revoked and the reference must be quarantined.

## 16. Authenticated evidence writer boundary — 2026-11-15

The server-only `recordAgentEffectVerificationEvidence` service now composes verifier bearer authentication, exact attempt/effect digest revalidation, payload integrity hashing, an injected read-only provider adapter, deterministic postcondition evaluation, and insertion of append-only evidence linked to the exact verifier grant. The adapter implementation digest and source system must match the authenticated verifier registry identity. For `confirmed_applied`, the evaluator's external reference must exactly match the reference returned by provider readback. Evidence persists only the verdict, reference, verifier identity/version, scope linkage, observation time and canonical evidence digest; raw provider observations and payload data are not stored.

This service never calls a mutating provider method and never transitions an attempt/effect to `committed`. It returns an inconclusive/negative observation as evidence but does not authorize retry or terminal recovery. No concrete provider adapter, provider credential, route, scheduler or production secret-store integration is configured. The injected adapter is trusted server code and must be registered/allowlisted by server configuration; accepting an adapter from request data would invalidate the trust model.

The evidence writer uses a deterministic idempotency key derived from the attempt ID and canonical evidence digest. Replaying an identical observation returns the existing evidence record rather than creating a duplicate. Credential revocation is also cleanup-retryable: if D1 revocation succeeds but secret deletion is unavailable, later revocation calls retry deletion for the already-revoked credential; authentication remains denied throughout.


### Atomic evidence-backed effect finalization — 2026-11-16

- [x] Added `commitVerifiedAgentEffect` as a server-only finalization primitive. It accepts an already-authenticated verifier principal and one exact immutable verification ID; it does not call a provider or execute/retry an effect.
- [x] Revalidates verifier ID/version/source/implementation digest, active verifier lifecycle, exact active verifier grant and tenant/resource/operation/effect scope, independence-domain separation, immutable attempt/effect/payload digests, `confirmed_applied` verdict, external reference and evidence digest.
- [x] Supports two narrowly bounded states: a still-live `started/executing` attempt, or an `outcome_unknown` attempt whose task is quarantined as `needs_human_review` and whose lease is expired/released. It does not resume the task.
- [x] Uses one D1 batch to transition the attempt first, then the effect, then append the audit event. Existing database triggers require the exact same verification evidence and external reference for both commit transitions.
- [x] Exact replay returns `already_committed`; mismatched verifier/grant/evidence or conflicting state returns a conflict. Concurrent failed finalization attempts do not append duplicate audit rows.
- [ ] CircleCI for the implementation and regression-test commits is pending. Local Bun execution and live D1 concurrency behavior are not yet verified.
- [ ] No provider adapter, production secret store, authenticated route, queue consumer, production D1 migration or external effect execution is enabled.

Operational boundary: this service may only be called from a trusted server-side path after verifier authentication. The principal is not request data. A committed effect is evidence-backed bookkeeping of an observed external result, not permission to repeat or mutate the external operation.


- [x] CI recheck: CircleCI `ci/circleci: verify` reported success for implementation/test checkpoints `7806139afe8df070b117ea4c7876d70ef7651337` and `0725a0d856e850813dfe76bc8436a81a92bba7d0`, and documentation checkpoint `e729de812f5802b129416d00895776e50701e1cc`. This records configured CI only; it is not a live-provider or production-D1 test.


### Reconciliation orchestration and finalization hardening — 2026-11-16

- [x] Corrected the finalizer's in-process trust-domain predicate so it rejects a verifier whose registered independence domain matches the executor's registered domain, as well as a principal that does not match its immutable registry identity.
- [x] Added a regression check that a suspended verifier cannot finalize an effect; the verifier must be active again before the successful commit test proceeds.
- [x] Added `reconcileAgentEffect`, a server-only orchestration primitive that authenticates, performs the allowlisted injected read-only lookup/evidence write, re-authenticates immediately before commit, and commits only a `confirmed_applied` result. Negative/inconclusive evidence is retained without commit.
- [x] CircleCI passed for trust-domain fix `64102f298ebf2c7dcbb7fb8495330bf3a29b2fe9` and suspended-verifier regression `86f2e9a65548d15d8d714dcc4a0b859bdcb20146`.
- [ ] CircleCI for orchestration commit `dfcd30710c0eb81bf55559a1eb3548f2ba6de96f` is pending at the time of this entry.
- [ ] No production route, provider implementation, production secret-store binding or live effect is enabled.

The orchestration function is not an HTTP endpoint and must only receive server-owned adapter and secret-store dependencies. It deliberately repeats authentication after provider readback to honor revocation races.
