# AI Policy Release Resolver — Server Contract and Integration Review

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Design review; no resolver source, persistence schema, active route, policy activation or authorization behavior changed.  
**Depends on:** `AI-POLICY-RELEASE-IMMUTABILITY-DESIGN-20261118.md`, `AI-TASK-ENVELOPE-V2-AND-ACTION-DIGEST-DESIGN-20261118.md`, and the V2 schema/digest source slice.

## 1. Review objective

Define the smallest safe resolver boundary before implementing it. The resolver must return the exact immutable authorization manifest named by a task. It must never turn a missing, unavailable, malformed or mismatched release into permission from the current process-global registry.

The resolver is not an authentication mechanism, tenant authorization mechanism, approval mechanism, or dispatcher.

## 2. Source-confirmed baseline

The current branch source was re-fetched during this review:

| Source | Observed behavior |
|---|---|
| `src/lib/ai/capability-registry.ts` | Exports process-global `AGENT_CAPABILITIES`; `authorizeAgentCapability` resolves from a module-level map. Current entries are read/prepare-only and execution-disabled. |
| `src/lib/ai/server-task-factory.ts` | `createSessionBoundAiTask` selects from the current static registry and emits schema V1 with literal `policyVersion: "commerce-ai-v1"`. |
| `src/lib/ai/task-authorization.ts` | `authorizeAiTask` parses V1 and calls `authorizeAgentCapability`; it does not resolve the task's policy version to immutable release content. |
| `src/lib/ai/execution-plan-contract.ts` | V1 plan equality is checked by policy-version string; capabilities are read from the static registry. |
| `src/lib/ai/action-manifest-contract.ts` | V1 manifest equality is checked by policy-version string; capabilities are read from the static registry. Result remains `dispatchable: false`. |
| `src/lib/ai/approval-contract.ts` and `task-bound-approval.ts` | Approval evidence and task-bound preflight compare policy-version strings; they do not resolve a historical immutable release. |
| `src/lib/ai/task-state-ledger.ts` | Persists only V1 envelopes today. It does not accept or persist the new V2 schema. |

Current V2 source files are separate additions: `aiTaskEnvelopeV2Schema` / `AiTaskEnvelopeV2` and `deriveAiTaskActionDigestV2`. They do not yet have a production caller, resolver, factory integration or ledger integration.

## 3. Proposed API boundary

The first implementation should be a server-only module with dependency injection. It must not import `AGENT_CAPABILITIES` as an authorization fallback.

Logical types:

- `PolicyReleaseIdentity = { policyReleaseId: string; policyManifestDigest: string }`
- `ResolvedPolicyRelease = { identity: PolicyReleaseIdentity; manifestSchemaVersion: 1; manifest: CanonicalPolicyManifest; canonicalManifestJson: string }`
- `PolicyReleaseResolution` is a discriminated union: success with the verified release, or a closed failure reason such as `release_not_found`, `release_unavailable`, `manifest_invalid`, `digest_mismatch`, `unsupported_manifest_schema`, or `identity_mismatch`.
- `PolicyReleaseRepository` exposes an exact lookup by release ID. The returned row must include the stored digest and canonical manifest bytes. A current-release pointer is a separate method and is called only by a trusted new-task factory, never by authorization of an existing task.

The public resolver operations are:

1. `resolvePolicyRelease(identity)`: fetch exact release ID, parse strict manifest schema, canonicalize using the declared schema version, recompute the domain-separated SHA-256, and require exact equality of both requested ID and stored/recomputed digest.
2. `resolveCapability(identity, capabilityId)`: call the exact release resolver, then find exactly one capability ID in that verified manifest. Duplicate IDs are invalid at manifest parse time. Return a cloned/immutable capability view or a typed missing-capability failure.
3. `resolveCurrentPolicyRelease()`: only for trusted server-side creation of new tasks; resolve the pointer once and then resolve its exact immutable identity. The pointer must never be consulted by task authorization, plan validation, approval validation or historical reads.

No resolver result may expose a mutable reference to a process-global manifest object. Prefer frozen/readonly output or a defensive copy.

## 4. Required invariants

1. **Exact pair:** task V2 release ID and digest must both match the repository row and recomputed digest.
2. **No fallback:** unknown ID, stale pointer, unavailable repository, malformed bytes, unknown schema, digest mismatch or missing capability all fail closed.
3. **No browser selection:** release ID and digest are selected by trusted server logic. Client-provided values are rejected/ignored at task creation input boundaries; the factory writes them after resolving the active pointer.
4. **No live alias:** `commerce-ai-v1` is an immutable ID, not a synonym for the latest registry.
5. **No historical inference:** V1 `policyVersion` cannot be upgraded by guessing a manifest. A compatibility lookup is allowed only when a reviewed immutable mapping exists for that exact identifier; otherwise the task is unresolved.
6. **No tenant substitution:** policy release resolution does not replace authenticated actor, role, tenant, resource-owner, resource-type, task-window or approval checks.
7. **No dispatch authority:** resolver output does not change `executionEnabled: false`, mode/risk ceilings or any `dispatchable: false` boundary.
8. **No mutable cache authority:** a cache may serve only a previously verified immutable ID/digest pair; cache miss or stale content cannot fall back to the current registry.
9. **No TOCTOU at creation:** a new task reads the current pointer once, resolves that exact release, then stamps ID and digest from the resolved object. It must not separately read ID and digest from two pointer snapshots.
10. **No partial acceptance:** a manifest is accepted as a whole. Unknown authorization fields or unsupported schema versions reject the entire release.

## 5. Canonical manifest verification requirements

The candidate manifest format already has a documented schema and independent digest. Before resolver source is added, the implementation contract must freeze:

- Exact top-level field order and exact capability field order.
- Locale-independent ordering for capability IDs, resource types and allowed roles.
- Duplicate detection before canonicalization.
- Exact compact UTF-8 serialization, no BOM and no trailing newline.
- Domain prefix and schema version bytes.
- Strict rejection of unknown fields, extra authorization fields, malformed enum values, duplicate IDs and non-canonical release identities.
- Whether descriptions are retained as display metadata while excluded from the authorization digest. This must match the candidate manifest document and cannot be inferred at runtime.

The resolver must verify canonical bytes from the stored manifest; it must not trust a stored digest column by itself.

## 6. Integration order after resolver tests

1. Add resolver types and pure canonical manifest verifier with fixture manifests only.
2. Add tests for valid release, unknown release, invalid schema, duplicate capability, unknown field, ID mismatch, stored digest mismatch, recomputed digest mismatch, missing capability, unavailable repository and immutable defensive-copy behavior.
3. Add tests proving that release B becoming current does not alter a task pinned to release A.
4. Add an explicit test-only resolver for `policy-v1` fixtures. It must be injected in tests and must never be registered as a production alias.
5. Add a trusted task-factory V2 path that obtains one resolved current release and writes its exact identity. Keep V1 factory behavior and parsing isolated for historical compatibility; do not silently migrate old tasks.
6. Add V2 authorization preflight that consumes the already resolved task-bound release and validates every capability/resource pair from that manifest, while preserving actor/tenant/owner checks.
7. Only after the active read/prepare path is covered, version downstream plan, delegation, action-manifest and approval artifacts to carry the exact same release pair. Preserve all V1 canonical bytes and keep all command execution disabled.
8. Reconcile the D1 persistence design, immutable release/event ledgers, task envelope persistence and Mission DAG before proposing any migration.

## 7. Current hard blockers and human gates

- The `commerce-ai-v1` manifest candidate is **not approved and not active**. Its digest is an integrity value, not owner approval or signature evidence.
- The V2 task schema/digest implementation has not yet passed Bun tests, TypeScript typecheck, lint or build on this branch.
- There is no resolver repository contract implemented against D1 or another durable authoritative store.
- The current task ledger and execution-plan ledger parse V1 only.
- Downstream plan, delegation, action-manifest and approval artifacts still use V1 policy-version strings.
- No production/persisted task-row inventory or historical policy-release mapping has been verified.

These blockers do not require stopping design/test-fixture work. They do prohibit activating a candidate, integrating the active authorization path, adding migrations or enabling execution.

## 8. Acceptance gate before active authorization integration

Active integration may be proposed only when all of the following are evidenced on one exact commit:

- V2 schema/digest focused tests pass, including fixed V1 compatibility and V2 golden vectors.
- TypeScript strict typecheck and lint pass.
- Resolver canonicalization and fail-closed tests pass.
- A reviewed immutable release identity is approved separately from its hash.
- Task factory stamps the resolved release pair server-side and does not accept client overrides.
- Authorization resolves only the task-bound pair and independently checks identity, tenant, role, owner, resource and task lifetime.
- Read/prepare-only and non-dispatchable assertions pass.
- No production D1 mutation, public deployment, merge or activation occurs without the separately required authorization.

## 9. Evidence boundary

This document records a static source review and an implementation contract. It is not a runtime resolver, test result, approval, migration plan approval or permission to activate `commerce-ai-v1`.

 
## 10. First isolated implementation slice (2026-11-18)

Added `src/lib/ai/policy-release-resolver.ts` and `tests/ai-policy-release-resolver.test.ts`.

The source slice now provides:
- Strict schema V1 for immutable policy manifests, including exact capability field allow-list, unique capability IDs, unique resource types/roles, and `executionEnabled: false` only.
- Locale-independent UTF-16 code-unit ordering and explicit fixed-field canonical projection.
- Domain-separated SHA-256 recomputation over canonical UTF-8 bytes.
- Exact task-pinned release ID + digest lookup through an injected repository interface.
- Fail-closed outcomes for missing/unavailable rows, malformed identities, invalid manifest bytes, ID mismatch and digest mismatch.
- Exact canonical-byte equality, which rejects noncanonical JSON and duplicate JSON object keys.
- Deep-frozen resolution output and capability lookup only within the verified release.
- No import of `AGENT_CAPABILITIES`, no current-release pointer, no latest alias and no fallback.

Tests authored for valid fixture resolution, the existing candidate golden digest, missing/unavailable release, malformed identity/digest, ID mismatch, stored/recomputed digest mismatch, strict schema, unknown fields, duplicate IDs/keys/scopes, noncanonical bytes, ordering invariance, disabled execution, frozen output and failed-resolution capability denial.

**Verification status:** source and tests are committed, but Bun tests, TypeScript typecheck, lint, build and CI have not been observed passing. The candidate golden-digest test is an authored regression test, not an executed result. No D1 repository adapter, resolver cache, current pointer, factory/authorization integration, migration, approval, activation or dispatch was added.


### Manifest identifier tightening — 2026-11-18

The isolated resolver schema now constrains capability IDs to canonical lowercase dot/hyphen-separated identifiers and resource types to lowercase underscore-separated identifiers, in addition to the fixed domain/mode/risk/scope/role enums. Duplicate resource types and roles remain rejected. Focused test assertions now cover malformed capability/resource identifiers, duplicate scope values and attempts to set `executionEnabled: true`. These are authored tests only; no execution result is claimed.

 
### Resolver-issued capability proof — 2026-11-18

Capability lookup now additionally requires the exact release object to be present in a module-private `WeakSet` populated only after successful verification. This prevents callers from forging a structurally similar `{ ok: true }` result and passing an unverified manifest into the capability lookup helper. The success wrapper is frozen. A negative test covers caller-forged resolution objects. This remains isolated utility behavior; no authorization route consumes it yet and tests remain unexecuted.


### Resolver input and execution-mode hardening — 2026-11-18

Further tightened the resolver boundary: release IDs, capability IDs and resource types have explicit canonical grammars; malformed runtime identity objects fail closed; policy manifests accept only `read` or `prepare` modes and require `executionEnabled: false`. A module-private verified-object set prevents capability lookup from accepting caller-forged resolution objects. Tests cover these negative cases. This remains a pure isolated resolver; no active route or repository adapter consumes it.
### Resolver boundary snapshot hardening — 2026-11-18

Static review identified that the resolver previously read task identity and repository record properties directly. Although the TypeScript interfaces describe plain records, runtime callers can supply accessors or inherited properties; direct property reads could invoke untrusted getters before schema validation.

- The resolver now snapshots both identity and repository record through the existing snapshotPlainData utility before reading fields.
- Strict schemas validate the exact identity pair and exact persisted-record shape after snapshotting.
- Accessor-backed identity and record fixtures are covered by negative tests that assert getters are never invoked.
- Malformed identity returns identity_mismatch; malformed repository records return manifest_invalid.
- This is source/test authoring only. Bun tests, typecheck, lint, build and CI have not been observed passing. No runtime authorization integration, D1 adapter, migration, release approval or activation was added.
### Candidate golden-vector test domain-separator correction — 2026-11-18

A further source-level review compared the resolver's digest domain separator with the candidate golden-vector test. The candidate test had a double-escaped `\\n` sequence, which would hash literal backslash-plus-`n` characters rather than the required newline bytes. The resolver's production domain separator and the fixture-record helper already used actual newline escapes. Corrected only the candidate golden-vector test input to use the same exact `SWENETR-AI-POLICY-RELEASE\nv1\n` byte prefix. The expected digest and candidate manifest were not changed. This is a source correction; the test has not been executed.
### Resolver digest end-anchor hardening — 2026-11-18

A separate regex-boundary review found that the resolver's task-identity and stored-record digest schemas used JavaScript `$` end anchors without an absolute-end assertion. JavaScript permits `$` to match before a final line terminator, so a digest ending in LF could pass the shape check despite the exact-identity contract. Both schemas now use a strict absolute-end negative lookahead; the unused duplicate digest-pattern constant was removed. Added tests require a task-pinned digest with final LF to fail before repository lookup and a stored digest with final LF to fail as malformed record data. Source/tests are authored; no test execution is claimed.
### Malformed task-digest failure assertion alignment — 2026-11-18

Follow-up review aligned the pre-lookup malformed-digest test with the resolver's typed failure contract: both malformed release identity fields and malformed digest syntax are rejected by the combined identity schema before repository access, so the expected result is `identity_mismatch` (not `digest_mismatch`, which is reserved for a syntactically valid requested digest that does not match stored/recomputed content). This corrects the test expectation only; resolver behavior is unchanged.
### Candidate source-identifier parity recheck — 2026-11-18

Re-fetched the current `capability-registry.ts` and `commerce-ai-v1.candidate.json` from this branch. A static identifier inventory found exactly nine registered capability IDs and exactly the same nine IDs in the candidate manifest, with no missing or extra IDs. The candidate remains a source-derived review artifact, not approval evidence. Its metadata now records the independent Python SHA-256 match and distinguishes that from the still-unexecuted resolver golden-vector test.
### Executable candidate-to-source field-parity guard — 2026-11-18

Added a resolver test that projects every authorization-relevant field from `AGENT_CAPABILITIES`, sorts capability IDs/resource types/roles with the same locale-independent code-unit comparator, and compares the complete projection to the frozen candidate manifest. This complements the golden digest check: a future registry change now makes the candidate snapshot test fail rather than silently leaving the review artifact stale. The test is authored and not executed.
### Authorization-field digest sensitivity and display-metadata invariance — 2026-11-18

Added tests that change capability ID, domain, mode, risk, scope, resource type and allowed role one at a time and require canonical bytes to change. A display-only `description` addition is excluded from the canonical projection, while `executionEnabled: true` remains schema-invalid. This covers the declared authorization-field sensitivity and display-metadata invariance rules at the canonical-byte layer. Tests are authored, not executed.
### Release identity and schema-version canonical binding — 2026-11-18

Extended the canonical sensitivity test to assert that changing the top-level `policyReleaseId` changes canonical bytes, and that unsupported manifest `schemaVersion` values are rejected. The release identity is therefore explicitly covered alongside capability authorization fields. Test source is authored; execution remains pending.
