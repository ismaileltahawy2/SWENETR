# AI Delegation V2 — Persistence and Security Boundary Audit

**Date:** 2026-11-18  
**Review ref:** `docs/core-architecture-boundary-map-20261114`  
**Scope:** Source-level review of delegation admission, task envelopes, task persistence, and execution-plan boundary.  
**Disposition:** Design audit only. No runtime, schema, authorization, or dispatch changes.

## Confirmed source behavior

1. `src/lib/ai/agent-delegation-contract-v2.ts` defines a strict V2 grant schema and a pure asynchronous admission validator. The validator returns `dispatchable: false` on acceptance and explicitly documents that it does not persist grants/nonces, check revocation, create child tasks, authenticate agents, or dispatch work.
2. The grant schema currently contains a plaintext `nonce` field (16–160 characters). `canonicalGrant` includes that nonce in the deterministic SHA-256 digest input. This is a source-level representation, not proof that a nonce is currently persisted to D1.
3. The schema carries `revocationRef`, but the validator does not resolve it against a durable revocation record. A syntactically valid reference is not proof that a grant is active or unrevoked.
4. `src/lib/ai/task-contract.ts` carries `parentTaskId` in the task envelope. This is JSON contract data; by itself it does not establish a relational parent-child constraint.
5. `src/lib/ai/task-state-ledger.ts` persists a task envelope and its initial queued event in a D1 batch. The reviewed insert does not write a relational `parent_task_id` column or a delegation grant record.
6. `src/lib/ai/server-task-factory.ts` creates session-bound human task envelopes. It does not implement delegated child-task creation or grant persistence.
7. `src/lib/ai/execution-plan-contract.ts` validates declarative read/prepare plans and returns `dispatchable: false`. It is a planning contract, not a delegation persistence mechanism.

## Confirmed gaps in the reviewed files

- No relational parent-child linkage was found in the reviewed task factory/ledger implementation.
- No durable grant issuance, nonce-consumption, or revocation lookup was found in the reviewed delegation validator or task ledger.
- The current grant contract models a raw nonce, while a future persistence design should avoid storing the raw nonce and should store only a cryptographic digest.
- The validator's own documented limitations mean its positive result cannot be treated as authorization to execute, evidence of non-revocation, or proof of one-time nonce consumption.

These are bounded findings about the files named above. They are not a claim that every migration or every module in the repository has been exhaustively searched.

## Design requirements before any implementation proposal

1. Persist a parent-child relation with same-tenant enforcement. The child envelope's `parentTaskId` must equal the authoritative relational parent ID.
2. Bind the grant to the authenticated requester, delegating agent, delegate agent, parent task, child task, tenant, policy version, correlation ID, and an immutable parent-task version snapshot.
3. Store a nonce digest only; enforce uniqueness at the database boundary and consume it atomically to prevent replay.
4. Persist grant issuance and revocation as auditable, append-only evidence. Admission must consult authoritative current revocation state rather than trusting `revocationRef` text.
5. Enforce expiry at the persistence/admission boundary using trusted server time. Reject grants outside the parent task's validity window.
6. Atomically create the grant, child task, and initial child state event, with idempotency behavior defined for retries.
7. Preserve tenant isolation and capability/resource/mode/risk ceilings. Keep capabilities restricted to read/prepare and execution disabled.
8. Do not add a mission foreign key until an authoritative mission ledger and its key semantics have been verified.
9. Do not introduce dispatch, execution, financial actions, or production writes as part of this work.

## Open verification

- The complete migration range 0185–0208 has not been exhaustively re-inventoried for delegation grant/revocation structures in this audit.
- The exact delegation test-file path was not established from the attempted lookup; no test execution is claimed.
- No Bun, Wrangler D1, or full migration replay was run.
- CI status observed for commit `30187b923931be654b2c41dbf16af213e051036d`: `ci/circleci: verify = pending`.

## Ordered next steps

1. Complete a bounded inventory of migrations 0185–0208 in small batches, recording every table, index, trigger, and relevant column.
2. Locate all delegation tests and all call sites of `validateAgentDelegationV2`, `parentTaskId`, and `revocationRef`.
3. Reconcile the raw nonce contract with a digest-only persistence design before proposing a schema.
4. Produce a migration-independent data model and transaction/idempotency specification for review.
5. Only after design review, prepare a separate implementation proposal. No migration or runtime behavior is authorized by this audit.
