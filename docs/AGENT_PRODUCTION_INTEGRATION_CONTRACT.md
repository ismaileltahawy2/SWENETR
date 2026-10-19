# SWENETR Agent Production Integration Contract

**Status:** Design contract / not production implementation  
**Scope:** Defines the minimum controls required before the in-memory agent governance and task lifecycle modules can be connected to SWENETR services.

This document does not claim that production authentication, durable storage, payment execution, or the Higgsfield application source migration is complete. The current governance and lifecycle modules are reference implementations with in-memory state.

## Non-negotiable invariants

1. **Identity is server-derived.** Never construct a trusted `Principal` from client-submitted role, tenant, owner, or `authenticatedByServer` fields. Resolve identity from a verified server session/token and map it to a current account and tenant membership.
2. **Authorization is enforced at the service and data layer.** UI visibility and policy-kernel checks are not security boundaries. Every read/write query must scope records to the authenticated tenant unless a separately verified owner operation explicitly authorizes broader access.
3. **Tenant scope is immutable per operation.** Ignore or reject client-provided tenant identifiers that conflict with the authenticated principal. Test cross-tenant reads, writes, task creation, transitions, and audit access.
4. **Persist state atomically.** A task transition must compare the expected version and atomically write the new status, incremented version, transition history, and audit event. Concurrent/stale transitions must fail closed.
5. **Audit is append-only.** Application roles, agents, and ordinary administrators must not update or delete existing audit events. Restrict database permissions and provide integrity monitoring/retention policy. Avoid secrets, payment-card data, credentials, and raw sensitive payloads in events.
6. **Separation of duties.** A requester/worker cannot approve its own task. Approval must be bound to the exact task version and proposed action; any material change invalidates the approval. High-risk actions require explicit policy and human approval as configured.
7. **Agents propose; trusted services execute.** Agents must not directly mutate ledgers, transfer money, issue refunds, grant access, modify audit history, read secrets, or invoke global operations. Such actions, if later supported, go through separately authorized service APIs with idempotency and reconciliation.
8. **Monitoring is metadata-minimal.** Owner dashboards must require server-verified owner authorization and expose aggregate/task metadata only. Do not return raw task payloads, credentials, customer records, or unredacted `reason` strings by default.
9. **Fail closed.** If identity, tenant scope, persistence, audit append, approval validation, or policy evaluation fails, do not perform the requested business side effect.
10. **No production rollout from this PR.** Merging code or passing unit tests does not establish that the app is integrated or safe to deploy.

## Runtime principal-role validation — 2026-10-19

The task lifecycle reference API now validates `Principal.kind` at create, read, history-read, and transition boundaries, rejecting unknown runtime values even when a TypeScript caller uses a cast or data crosses an untyped boundary. This prevents an unknown role label from inheriting requester-ID-based permissions such as task cancellation. It is defense in depth only: production roles and tenant membership must still be resolved from a trusted server identity provider and validated at the service/data layer.

## Reference audit append guard added during review

The in-memory `AuditLedger.append(event, actor)` reference API now requires a server-authenticated principal, checks that the event's actor ID and kind match that principal, and requires non-owner event tenant scope to match the principal's tenant. This is a defense-in-depth check for tests and reference callers only; it does not authenticate the principal itself, provide durable/tamper-evident storage, or replace database permissions and service-layer authorization. The production audit writer must derive the actor from trusted server context and must not accept a caller-supplied principal as proof of identity.

## Reference task-reason secret screening added during review

The in-memory task creation path rejects reasons containing a small set of obvious secret markers (for example, password, secret, token, card_number, and CVV), and a regression test covers this guard. This is only a heuristic: it can miss secrets without these markers and can reject harmless text. Production must apply data minimization, structured reason codes, redaction before logging/persistence, and appropriate secret/PII detection at trusted service boundaries; never rely on this keyword check as a complete DLP control.

## Reference transition evidence hardening added during review

The in-memory task transition record now captures the task version and proposed action observed immediately before each transition. This makes the reference history explicit about which version/action an approval transition reviewed and is covered by a regression test. It is not a substitute for a durable approval entity or a database transaction: production must bind the approval to the exact persisted task version and action, invalidate it on material changes, and atomically commit task state, approval decision, history, and audit evidence.

## Required service boundaries

Implement these behind explicit interfaces before replacing the reference stores:

- **Identity resolver:** server-only adapter that returns a verified principal and current tenant membership.
- **Authorization service:** checks role, action, tenant, resource ownership, risk, and approval requirements at every service entry point.
- **Task repository:** durable task reads/creates and atomic version-checked transitions; unique task IDs and database constraints.
- **Transition-history repository:** durable history committed in the same transaction as the task transition.
- **Audit writer/reader:** append-only event writes; separately authorized and tenant-scoped reads; retention and integrity controls.
- **Approval service:** reviewer independence, approval tied to task/action/version, expiry or revocation rules, and immutable decision record.
- **Execution adapter:** allowlisted business-service calls only, idempotency keys for retries, bounded timeouts, and reconciliation for uncertain outcomes.
- **Owner monitoring query:** aggregate-only, server-authorized data access with pagination and explicit redaction.

Do not let the in-memory `TaskLifecycle` or `AuditLedger` silently become the production source of truth. Keep interfaces provider-neutral until the actual app/database bindings are inspected and verified.

## Minimum verification gate

Before any production integration or release, automate and document:

- Unauthenticated and forged-role requests are denied.
- A merchant cannot read or mutate another merchant's products, tasks, history, or audit records by changing IDs.
- Tasks without a tenant scope, or with a blank/whitespace tenant identifier, cannot be accessed by tenant participants merely through a matching requester or agent ID; only explicitly authorized global operations may access unscoped tasks.
- The central orchestrator must carry a trusted, task-matching tenant scope for task creation and task-level actions; its agent ID alone is never a cross-tenant privilege. Only the verified owner may create unscoped global tasks.
- Client-supplied owner/admin/tenant fields cannot elevate privileges.
- A non-owner cannot obtain global monitoring or cross-tenant audit data.
- A worker/requester cannot approve its own task; reviewer and task tenant must match.
- Approval becomes invalid after task/action/version changes.
- Concurrent transitions with the same expected version cannot both succeed.
- Task status, version, history, and audit event commit atomically or not at all.
- Audit records cannot be updated/deleted by application identities; failures prevent sensitive side effects.
- Retried execution requests are idempotent and uncertain payment/business outcomes can be reconciled.
- Logs, errors, snapshots, and telemetry are checked for secrets and personal/payment data leakage.
- Backup/restore, retention, migration rollback, rate limits, abuse controls, and operational alerting are tested.
- Existing complete test suite, typecheck, lint, build, and deployment-specific smoke tests pass in the real target environment.

## Rollout sequence

1. **Inspect actual source and bindings:** identify the real server entry points, session provider, database schema, and deployed source revision. Do not infer these from the governance reference modules.
2. **Design durable schema and constraints:** tasks, transition history, approvals, audit events, tenant membership, idempotency keys, and retention.
3. **Implement adapters and transactional services:** add migrations and integration tests against a disposable test database, never production data.
4. **Threat-model and independent review:** review authorization paths, tenant isolation, audit integrity, concurrency, and sensitive-action gates.
5. **Shadow/read-only verification:** compare expected policy decisions and monitoring aggregates without executing side effects.
6. **Controlled staged rollout:** feature-flagged, monitored, reversible, with tested rollback and explicit approval.
7. **Production acceptance:** verify the deployed URL, authenticated and unauthenticated paths, tenant boundaries, monitoring authorization, and operational alerts. Record evidence and revision identifiers.

## Current known gaps

- The current governance/task stores are in-memory reference implementations.
- This repository's README states that the full application source migration from Higgsfield is not complete.
- The public Higgsfield URL has previously returned an authentication-layer 401 before application routes/assets; CI success in this repository does not resolve or validate that issue.
- No durable audit database, production identity adapter, real payment processor, or production app integration is claimed by this document.



### Additional monitoring hardening — 2026-10-19

- Corrected recent audit event ordering to compare parsed timestamps (actual instants) rather than timestamp strings, which can misorder equivalent moments represented with different UTC offsets.
- Monitoring snapshots, audit appends, task creation, and task transitions now require an explicit ISO-8601 date-time with timezone and reject date-only strings and impossible calendar dates.
- Audit events are ordered by parsed instant, with event ID as a deterministic tie-breaker. Regression tests cover UTC-offset ordering and malformed, date-only, and impossible timestamps across all three boundaries.
- Monitoring implementation/test commits: 840223999b281eb76b41a7669fd73fc64db60e5c and 174ff17e7cd6d2ef23f07ba7b083a9ca25606494. Audit/lifecycle implementation commits: 1319f27e12a1b6e976dbef28d260321abb3c28c7 and b93653c5e7d237a7748a8bfd323fefc65f1476d6; regression tests: 29394d8d5739bc24930031daa9edfbf6797eaa28 and f9e748f2fb98ea48a573acd3a6550d527fa15746.
- The latest CI result remains unconfirmed and must be checked before this change is marked fully verified.

## Change control

Treat this contract as a minimum security gate. Any proposal to relax an invariant must document the threat, compensating control, affected data/actions, test evidence, and explicit owner approval before implementation.


## Autonomous verification and change log

### Operating rule (2026-10-19)

- Run the automated test suite and TypeScript typecheck for every pull-request update, including documentation-only updates. The PR workflow no longer filters out changes by file path.
- When a test or review identifies a reproducible defect, fix it on the existing feature branch, add a regression test where practical, update this contract or the relevant project documentation, and rerun the full checks without waiting for another user prompt.
- Continue to keep changes reviewable and unmerged. Do not merge, deploy, migrate hosting, alter production data, or delete the existing Higgsfield copy as part of autonomous verification.
- Do not report a check as passed until its completed workflow result confirms success. CI success is not production acceptance; production URL, authentication, tenant isolation, and deployment-specific smoke tests require separate evidence.
- This is an in-conversation operating instruction, not a persistent background worker. It does not guarantee that an assistant process will continue running after the conversation ends.

### Verification record — 2026-10-19

- Added regression coverage for TaskLifecycle.transition optimistic concurrency: stale and non-integer expected versions must be rejected without changing task state or history; the current version is accepted.
- Commit: fda3d67e2c4ee6cb33a9641259324e26638c801e.
- Automated workflow: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39195773963
- Result confirmed: full automated test suite passed and TypeScript typecheck passed.
- Pull request #5 remains open, draft, and unmerged. No production deployment was performed.
- Workflow trigger broadened in commit c317dceb386720419adb580c96cd6e743807bb3d so documentation-only PR updates also invoke checks. A new run for that workflow change was not yet visible when checked; verify its completed status before treating the trigger change as validated.



### Latest verification follow-up — 2026-10-19
- The first CI attempt after strict timestamp validation failed: the new regular-expression helper was over-escaped, so valid ISO timestamps were rejected and 36 tests failed (29 passed). The failure was inspected from the Actions job log rather than treating the run as a pass.
- Corrected the escaping in both audit and task-lifecycle validators. This is a code fix, not a relaxation of validation.
- A fresh CI result for the corrected commit is still pending; do not mark the branch green until the workflow completes.


### CI regression follow-up — 2026-10-19 04:31 UTC
- The next Actions run reached 61 passing tests and 4 failures. Log inspection isolated the remaining failures to two incomplete parts of the strict-timestamp change: the monitoring validator still had an over-escaped regular expression, and task transitions still used `Date.parse` directly rather than the shared strict validator.
- Corrected the monitoring regex and routed task-transition validation through the strict ISO date-time validator. The creation-time strict validator and audit regex correction were already in place.
- Await a fresh run on the latest PR revision; prior failed runs are not evidence of success, and typecheck was skipped after test failure.


### Audit action vocabulary hardening — 2026-10-19

- The reference audit append guard now rejects action strings that are not members of the SWENETR `Action` vocabulary. This prevents malformed or arbitrary labels (including unrecognized mutation-like labels) from being accepted as if they were governed actions.
- Added a regression test for an unrecognized `audit:delete` action. The existing explicit `audit:modify` rejection remains in force.
- This validates event shape only; it does not make the in-memory ledger durable, tamper-evident, or independently authenticated. Production must keep action enums constrained at the API/schema boundary and use trusted server-side audit writers.
\n\n## Runtime role validation at governance and monitoring boundaries — 2026-10-19\n\nThe shared governance policy now exposes a runtime role guard and applies it before audit authorization, including tenant-scoped audit reads. The owner monitoring projection independently rejects unknown runtime role values. Regression tests cover untyped/forged role labels at both boundaries. This remains defense in depth only: a valid role label is not proof of identity; production must still derive principals from trusted server authentication and enforce authorization in the service and data layers.\n