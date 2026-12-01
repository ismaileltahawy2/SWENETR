# AI Task Envelope V2 and Action Digest V2 — Compatibility Design

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Architecture contract with first V2 schema/digest source slice added; resolver, route integration, persistence and runtime authorization remain unimplemented.

## 1. Decision

Introduce a separately named Task Envelope V2 schema/type and a separately named V2 action-digest function. Do not mutate the existing `aiTaskEnvelopeSchema`, `AiTaskEnvelope` type, or `deriveAiTaskActionDigest` behavior in place.

The current V1 contract is consumed by task authorization, task-state persistence, action-manifest validation, execution-plan validation, approvals and tests. Replacing the existing exported type with a V1/V2 union before each consumer has an explicit version branch would create a broad compatibility change and could silently reinterpret persisted V1 envelopes.

The V2 contract must bind every new task to the exact immutable policy release pair:

- `policyReleaseId`
- `policyManifestDigest`

The release pair is selected by trusted server code. It is never accepted from browser input.

## 2. Task envelope contract

### V1 — frozen compatibility contract

Keep `aiTaskEnvelopeSchema` with `schemaVersion: 1` and its `policyVersion` string unchanged. Preserve the existing V1 parser, inferred type, persisted JSON bytes and historical action-digest projection.

Do not backfill V1 rows by guessing a digest from the current capability registry. A historical V1 policy identifier without a verified immutable release remains unresolved for any operation that requires exact policy evidence.

### V2 — new strict contract

Add a separately exported `aiTaskEnvelopeV2Schema` and `AiTaskEnvelopeV2` type. It retains the existing task identity, principal, tenant, intent, mode, resource scope, capability IDs, correlation/idempotency/approval references and timestamp constraints. It changes the policy binding from the unqualified V1 `policyVersion` field to the explicit pair:

```ts
schemaVersion: 2;
policyReleaseId: boundedId;
policyManifestDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/);
```

The V2 object remains `.strict()`. It must not accept both V1 `policyVersion` and V2 release fields as interchangeable aliases. This avoids two competing policy identities in one task. The release ID must use a canonical lower-kebab grammar (for example, `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*# AI Task Envelope V2 and Action Digest V2 — Compatibility Design

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Architecture contract proposal only. No source, migration, route, policy activation or runtime authorization changes.

## 1. Decision

Introduce a separately named Task Envelope V2 schema/type and a separately named V2 action-digest function. Do not mutate the existing `aiTaskEnvelopeSchema`, `AiTaskEnvelope` type, or `deriveAiTaskActionDigest` behavior in place.

The current V1 contract is consumed by task authorization, task-state persistence, action-manifest validation, execution-plan validation, approvals and tests. Replacing the existing exported type with a V1/V2 union before each consumer has an explicit version branch would create a broad compatibility change and could silently reinterpret persisted V1 envelopes.

The V2 contract must bind every new task to the exact immutable policy release pair:

- `policyReleaseId`
- `policyManifestDigest`

The release pair is selected by trusted server code. It is never accepted from browser input.

## 2. Task envelope contract

### V1 — frozen compatibility contract

Keep `aiTaskEnvelopeSchema` with `schemaVersion: 1` and its `policyVersion` string unchanged. Preserve the existing V1 parser, inferred type, persisted JSON bytes and historical action-digest projection.

Do not backfill V1 rows by guessing a digest from the current capability registry. A historical V1 policy identifier without a verified immutable release remains unresolved for any operation that requires exact policy evidence.

### V2 — new strict contract

Add a separately exported `aiTaskEnvelopeV2Schema` and `AiTaskEnvelopeV2` type. It retains the existing task identity, principal, tenant, intent, mode, resource scope, capability IDs, correlation/idempotency/approval references and timestamp constraints. It changes the policy binding from the unqualified V1 `policyVersion` field to the explicit pair:

```ts
schemaVersion: 2;
policyReleaseId: boundedId;
policyManifestDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/);
```

, maximum 128 characters) and must be rejected rather than trimmed or case-normalized; the digest must be exact lowercase `sha256:` plus 64 hexadecimal characters. This keeps release identity comparison byte-stable across runtimes.

All V1 semantic guards remain: expiry after creation, execute intent requires idempotency and approval references, capability IDs unique, resource tuple identities unique, and every resource tenant matches the task tenant. Existing maximum lengths/counts and timestamp validation remain identical unless a separately reviewed contract change is recorded.

A small version-discriminating parser may be added for read paths, but it must return a tagged V1-or-V2 union. It must not coerce, upgrade, fill defaults into, or rewrite V1 input.

## 3. Action digest contract

### V1 — byte-preserving

Keep `deriveAiTaskActionDigest(AiTaskEnvelope)` and its exact canonical JSON field order unchanged. Its current projection includes `policyVersion`, omits `correlationId`, and preserves resource-scope order while sorting capability IDs. These details are historical digest semantics and must not be modified under the V1 function name.

### V2 — domain-separated

Add a distinct `deriveAiTaskActionDigestV2(AiTaskEnvelopeV2)`. Its canonical projection mirrors the V1 projection and field order, except:

- `schemaVersion` is the literal `2`.
- Replace `policyVersion` with `policyReleaseId` followed by `policyManifestDigest`.
- Retain the V1 handling of resource-scope order, sorted capability IDs, optional values normalized to `null`, and omission of `correlationId`.

Compute the digest over UTF-8 bytes of:

```text
SWENETR-AI-TASK-ACTION
v2
<canonical compact JSON>
```

The prefix is part of the digest input. This prevents V2 digest bytes from colliding semantically with unversioned V1 canonical JSON. The implementation must use fixed field order and must snapshot/validate plain data before serialization, matching the existing defensive treatment of hostile objects.

Do not overload the V1 digest function with a union argument. Dispatch to the V1 or V2 digest implementation only after a successful version-specific parse.

## 4. Cross-artifact binding rules

A V2 task's `(policyReleaseId, policyManifestDigest)` pair becomes the immutable source of truth for all new downstream artifacts.

1. Task factory resolves the trusted active release server-side, verifies its manifest digest, resolves every requested capability from that release, then constructs V2. It must not select capabilities from the global registry independently of the release.
2. Task authorization resolves the task-pinned pair and checks capability, role, mode, risk, scope, resource type and execution-enabled state against that exact manifest. No fallback to `AGENT_CAPABILITIES`, current/latest or a same-name release with another digest.
3. Execution Plan V2 carries the exact pair and rejects any mismatch with its task.
4. Action Manifest V2 carries the exact pair; its digest includes both values. It remains `dispatchable: false`.
5. Approval Evidence V2 carries the exact pair and action digest. Task-bound approval requires exact equality across task, action manifest and approval evidence.
6. Delegation V2 must bind the same pair through a separately versioned delegation/grant canonical contract. Do not change existing V2 delegation canonical bytes in place; introduce a new grant schema version if release binding changes its digest.
7. Every denial, audit record and persisted result that claims a policy decision must identify the exact release pair or explicitly record that historical evidence is unresolved.

No downstream artifact may infer a missing digest from a release ID alone.

## 5. Persistence and rollout boundary

This document does not authorize DDL. Before persistence work, reconcile:

- task envelope JSON version and any indexed release columns;
- task action digest storage and replay/readback;
- plan, action-manifest and approval ledger projections;
- Mission DAG root/child membership and grant/event trigger ownership;
- delegation nonce digest-only-at-rest and replay/revocation semantics;
- migration numeric-prefix collisions and D1 atomic batch/trigger behavior.

The first runtime slice, once separately authorized by the implementation queue, is limited to the active server-side task factory and read/prepare authorization path. Existing browser-facing request schemas must not gain client-controlled policy fields. Existing V1 task rows remain historical; no retroactive authorization is granted. Execute, dispatch, scheduler, financial commands and payouts remain disabled.

## 6. Required tests before runtime integration

### Task envelope V2
- accepts a valid V2 task with a well-formed release ID and SHA-256 digest;
- rejects missing release ID/digest, malformed digest, V1 `policyVersion` field, unknown fields and mixed V1/V2 policy fields;
- preserves all V1 semantic guards and tenant/resource constraints;
- version-discriminating parser returns V1 unchanged and V2 unchanged without coercion;
- V1 fixture parse and serialized representation remain byte-for-byte unchanged.

### Action digest V2
- fixed golden canonical JSON and independently calculated SHA-256 vector;
- deterministic repeated digest;
- changing release ID or manifest digest changes the digest;
- changing any authorization-relevant task field changes the digest;
- capability ID ordering is invariant as in V1; resource-scope order remains intentionally preserved;
- hostile accessors, exotic prototypes, symbol keys and non-plain data fail without invoking getters;
- V1 known digest fixture remains exactly unchanged.

### Resolver and integration
- unknown release, digest mismatch, missing capability and unsupported manifest version fail closed;
- no fallback to current global registry or latest pointer;
- task factory never accepts browser-selected release fields;
- active read/prepare route uses the same verified release pair from creation through authorization;
- release pointer changes concurrent with task creation cannot mix one release ID with another manifest digest;
- V1 task without resolvable immutable release cannot be newly authorized through a guessed current manifest;
- all outputs remain non-dispatchable and execute mode remains rejected.

## 7. Implementation sequence

1. Add canonicalization golden vectors and test-only fixtures; do not edit runtime contracts yet.
2. Add V2 task schema/type alongside V1, with schema tests only.
3. Add V2 action digest alongside V1, with golden vectors and V1 regression.
4. Add the immutable server-side release resolver and resolver tests.
5. Integrate the factory and authorization path behind fail-closed tests.
6. Version downstream plan/action/approval/delegation contracts and ledger projections.
7. Reconcile and review DDL only after the Mission DAG, nonce and D1 atomicity gates are closed.
8. Run focused tests, full Bun suite, typecheck/build, isolated D1 replay and exact-SHA CI.

## 8. Evidence boundary

**Source-confirmed baseline:** V1 task schema is strict and contains only `policyVersion`; V1 action digest includes that string and has no release digest; active authorization currently resolves capabilities through the process-global registry. Existing task and digest tests cover V1 behavior.

**Not verified:** persisted V1 task population, hosted ledger state, V2 implementation, resolver behavior, test execution, D1 replay or live D1 concurrency.

No runtime behavior, schema, permissions, task dispatch, financial action, production database, merge or deployment is changed by this design.

## 9. Implementation reconciliation — 2026-11-18

The first source/test slice has now been added:

- `src/lib/ai/task-contract.ts`: separate strict `aiTaskEnvelopeV2Schema` and `AiTaskEnvelopeV2`; the V1 schema and inferred type remain unchanged.
- `src/lib/ai/task-action-digest.ts`: separate domain-separated `deriveAiTaskActionDigestV2`; the V1 digest function body and projection remain unchanged.
- `tests/ai-task-contract.test.ts`: V2 policy-pair syntax, strict mixed-version rejection, V1/V2 parser separation, duplicate capability/resource and tenant-scope cases.
- `tests/ai-task-action-digest.test.ts`: fixed V1 regression value, V2 golden vector, capability-order invariance, resource-order sensitivity, policy-pair binding, correlation-ID omission and accessor rejection.

The golden vector's digest value was independently recomputed and matches the source fixture. Its corrected byte lengths are 716 bytes for canonical JSON and 742 bytes for the complete domain-separated input. The V1 fixture is 499 bytes and its expected digest was independently recomputed.

**Not yet verified:** Bun execution, TypeScript typecheck, lint, full suite, build and CI. The V2 digest function accepts a typed envelope like the existing V1 function; callers must parse with `aiTaskEnvelopeV2Schema` at their trust boundary. No version-discriminating parser, factory integration, resolver, downstream contract migration, DDL, policy activation or dispatch was added. The synthetic release pair in tests is not a real release identity or approval.

The implementation sequence is now: (1) golden vector and compatibility anchors — source fixture and independent calculations complete; (2) V2 schema and digest with focused tests — source added, execution pending; (3) validate test/type/lint results and fix any defects; (4) immutable resolver design review and resolver tests; (5) only then consider active factory/read-prepare authorization integration.

A strict-termination refinement was also applied to the V2 release-ID and digest regexes: they now require the absolute end of the input, not JavaScript's `$` behavior that can match before a final line terminator. Focused schema cases reject trailing LF on either field. This is part of canonical byte identity, not normalization.

 
### Version-discriminated parser addition — 2026-11-18

Added `aiTaskEnvelopeVersionedSchema` and `AnyAiTaskEnvelope` as a separate additive union of the unchanged V1 schema and strict V2 schema. Focused tests cover exact V1/V2 acceptance and reject unsupported numeric versions, stringified versions and mixed V1/V2 policy fields. Existing V1-only consumers remain on `aiTaskEnvelopeSchema`; this parser is not yet wired into task persistence or active authorization.

A standalone Node.js verification also rechecked the V2 release/digest regex behavior and independently recomputed the golden vector: canonical JSON 716 bytes, full input 742 bytes, expected digest `sha256:7de2d0e3…0ece96`. This is a direct script check, not the Bun test suite or TypeScript typecheck.

