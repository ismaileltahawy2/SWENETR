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


## Expanded migration and test inventory — 2026-11-18

The branch tree was enumerated and every AI-related migration from 0185 through 0208 was inspected by exact path. The range also contains unrelated commerce migrations sharing numeric prefixes 0180, 0201 and 0202; do not infer one-file-per-prefix. AI migration inventory:

| Migration | Confirmed responsibility | Delegation grant/revocation persistence? |
|---|---|---|
| 0185 | One-time human approval consumption, unique approval ID, append-only | No; approval consumption is not agent delegation nonce consumption |
| 0186 | Task run and append-only state-event ledger | No parent-task column or delegation grant table |
| 0187 | Task transition graph and immutable task/event retention | No |
| 0188 | Human approval consumption advances the matching execute task and appends event | No; human approval only |
| 0189 | Immutable read/prepare task result ledger | No |
| 0190 | Result schema and task validity-window guard | No |
| 0191 | Immutable human approval evidence, expiry and task binding | No; approval records are not delegation grants |
| 0192 | Immutable read/prepare execution-plan ledger and content guard | No |
| 0193 | Read/prepare success transition allowance | No |
| 0194 | Bounded output only for read tasks | No |
| 0195 | Plan resource-version and unique-step integrity guards | No |
| 0196 | Capability/resource-type parity and timestamp consistency | No |
| 0197 | Plan step shape and valid timestamp guards | No |
| 0198 | Read/prepare expiry timeout transitions | No |
| 0199 | Results require active read/prepare task | No |
| 0200 | Timeout requires expiry and no persisted result | No |
| 0201 (AI file) | Completed read requires output | No |
| 0202 (AI file) | Completed read requires exactly one evidence record | No |
| 0203 | Output only for completed results | No |
| 0204 | Successful read/prepare requires persisted result | No |
| 0205 | Every task starts queued at version zero | No |
| 0206 | Successful persisted result allows completion-only transitions | No |
| 0207 | Execution-plan capability registry parity repair | No |
| 0208 | Execution-plan dependency cycle and capability/resource guard repair | No |

**Bounded conclusion strengthened:** within the complete AI migration set 0185–0208, no delegation grant table, delegation nonce-consumption ledger, delegation revocation ledger, or relational parent-task column/FK was found. This statement is limited to the AI migrations enumerated above; it is not a claim about every table in the entire database.

## Delegation test and contract inventory

- Exact test: `tests/ai-agent-delegation-contract-v2.test.ts`. It covers deterministic grant digest vectors, order-independent canonicalization, accepted strict-subset delegation with `dispatchable: false`, requester and mission binding, stale parent version, child identity, tenant/resource/version boundaries, capability expansion, capability/resource consistency, and execution rejection. It is pure contract coverage; it does not exercise a D1 grant store, nonce replay, durable revocation, relational parent-child integrity, atomic child creation, or cross-isolate races.
- The task envelope schema in `src/lib/ai/task-contract.ts` includes nullable `parentTaskId`; the legacy `agentDelegationEnvelopeSchema` also contains a textual `revocationRef`. Neither schema itself persists or resolves a grant.
- `src/lib/ai/task-state-ledger.ts` inserts `ai_task_runs` and the initial queued event in one D1 batch. The persisted table definition has no `parent_task_id` column. The function accepts a validated task envelope but has no grant argument or delegation-specific transaction.
- `src/lib/ai/execution-plan-ledger.ts` loads the persisted envelope before validating and persisting a plan; it returns `dispatchable: false`. This is useful precedent for DB-authoritative task reads, but not a delegation ledger.
- `tests/ai-agent-delegation-contract.test.ts` remains a separate legacy-contract suite. The V2 test path is confirmed above. No tests were executed during this inventory.

## Security interpretation and design correction

The 0185 one-time human approval consumption table is a useful pattern for a future delegation nonce ledger (unique one-time key plus append-only records), but it must not be repurposed or described as delegation persistence: its identity and trigger semantics are explicitly human approval-specific. Likewise, 0191 approval evidence and 0201 action manifests do not establish agent grant issuance or revocation.

The V2 `nonce` is included in the canonical grant digest. A future persisted design should introduce a separate digest-only nonce field/derivation contract and a uniqueness constraint; simply hashing the existing grant while retaining the raw nonce in a future JSON grant record would not satisfy the storage minimization requirement. Revocation should be a separately append-only event or immutable revocation row keyed to the grant identity, with authoritative active-state resolution at admission.

No migration or runtime change is proposed in this audit. Continue next with all call sites and the mission identity source-of-truth. The presence of a UUID `missionId` in V2 is not evidence of a mission ledger; do not add a mission FK until one is verified.


## Reconciliation with existing mission/DAG design artifacts — 2026-11-18

The repository already contains substantial *proposed* design work that predates this audit. The following documents were located and inspected:

- `docs/SWENETR-MISSION-DELEGATION-PERSISTENCE-GAP-AUDIT-20261116.md`
- `docs/SWENETR-MISSION-DELEGATION-DATA-MODEL-DESIGN-20261116.md`
- `docs/SWENETR-MISSION-DAG-D3-CROSS-TASK-PERSISTENCE-SCHEMA-DESIGN-20261116.md`
- `docs/SWENETR-MISSION-DAG-D3C-ADMISSION-WRITER-AND-DIGEST-HARDENING-REVIEW-20261116.md`
- `docs/SWENETR-AGENT-DELEGATION-GRANT-V2-IMPLEMENTATION-20261116.md`
- `docs/SWENETR-MISSION-DAG-D0-MIGRATION-SEQUENCE-AUDIT-20261116.md`

These are design/audit artifacts, not proof of deployed or committed schema. The AI migration inventory 0185–0208 remains authoritative for the current DDL and contains no mission/delegation tables.

**Design drift requiring reconciliation before any new schema work:**

1. The earlier mission data-model document proposes `ai_mission_steps`; the later D3 cross-task design explicitly says no `ai_mission_steps` table and instead uses `ai_mission_task_memberships` plus task-level dependency edges. These are materially different relational models. Do not combine them implicitly; designate one canonical D3 design after comparing their invariants and acceptance tests.
2. The proposed nonce field is described variously as `nonce_key` / `nonce` with tenant uniqueness. The current V2 contract carries a raw nonce inside the canonical grant content. A digest-only-at-rest design needs an explicit canonicalization/compatibility decision: define a separate nonce digest field and ensure the raw value is never written to grant JSON, logs, or event payloads. A hash of a record that still stores the raw nonce is not digest-only storage.
3. Earlier designs include grant rows and append-only grant events, with trigger-generated grant event and child membership. This is stronger than the current source but remains proposed. The exact trigger ownership, insertion order, and transaction atomicity must be reconciled with the existing task ledger's queued-event guard before DDL is authored.
4. Earlier D3c review identifies important writer-boundary issues: capability registry checks are server-authoritative, parent version must be compared inside the admission batch, and trigger-generated mission root membership / delegated-child membership must not be optional. Preserve these findings; do not re-open them as if newly discovered.
5. The earlier D0/D3 migration-sequence audit and the D3 design documents must be checked together for duplicate migration-prefix allocation and migration ordering before assigning any future migration number.

**Updated conclusion:** this is not a blank-page design task. The next work is a consistency/reconciliation pass across the existing D0/D3/D3c artifacts, current V2 source and the complete 0185–0208 migration inventory. Produce one canonical schema contract and a conflict register; do not create another competing schema proposal or migration yet. The unresolved existence of an authoritative mission *runtime ledger* remains confirmed by current migrations/source; proposed documentation alone does not establish it.
