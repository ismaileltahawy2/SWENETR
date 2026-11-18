# AI Policy Release — Versioned Artifact Binding Audit

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Static source audit and independent digest recomputation only. No runtime, schema, migration, policy activation, dispatch or authorization behavior changed.

## 1. Exact source baseline

The audit fetched these exact branch files and blob identities:

| File | Blob |
|---|---|
| `src/lib/ai/capability-registry.ts` | `56127b8c378c244fc23e16a0dd0a276be5948246` |
| `src/lib/ai/task-contract.ts` | `8ed9404d9648458a5daa7afd67dd8789870b5664` |
| `src/lib/ai/server-task-factory.ts` | `450e50083746716375f495b4ded2ee1618d8031e` |
| `src/lib/ai/task-authorization.ts` | `517ed1c3f45fdd97932a5a13fb73cd07574188af` |
| `src/lib/ai/task-action-digest.ts` | `2f357a0a802e91aa37d620eab9ee3cca00345ef9` |
| `src/lib/ai/execution-plan-contract.ts` | `a6f92317517d3d0960657825608837c7f1b71ff4` |
| `src/lib/ai/action-manifest-contract.ts` | `c7060af36eae6aba5ddaff1e4d5df2dfebbd9c23` |
| `src/lib/ai/approval-contract.ts` | `512cbb0457c6c9b5f6ed10a2c456c109629c7e98` |
| `docs/ai-policy/commerce-ai-v1.candidate.json` | `73a5f36a63019e11f14b77b55185f59d1bc6ffe3` |

## 2. Candidate manifest completeness and digest

The current `AgentCapability` interface contains exactly these authorization-relevant fields:

- `id`, `version`, `domain`, `mode`, `risk`, `scope`
- `resourceTypes`, `allowedRoles`, `executionEnabled`

The candidate contains all nine registered capability entries and all nine authorization-relevant fields listed above. The source-only `description` field is excluded by the candidate's declared canonicalization as non-authoritative display metadata. No additional `allowedActions`, `maxItems` or `constraints` field exists in the inspected interface or registry entries.

**Independent digest recomputation completed:** a separate Python standard-library implementation rebuilt the canonical manifest from the nine exact capability values, sorted capability IDs/resource types/roles using the specified order, serialized compact UTF-8 JSON, prepended `SWENETR-AI-POLICY-RELEASE\nv1\n`, and computed SHA-256. Result:

`sha256:a37d4c5ca196392ad43333e535dd746b207542d5a5f85e8d1effb20d5869847d`

This exactly matches the candidate's declared digest. This closes the *independent recomputation* item for this candidate snapshot only. It does not prove the candidate was approved, signed, persisted, activated, or loaded by an active route. The resolver test suite now contains an authored candidate golden-digest test, source-registry parity test, ordering invariance test, display-description invariance test and authorization-field sensitivity checks. These tests have not been executed.

## 3. Exact version-1 binding gaps

| Artifact | Current source behavior | Required forward-compatible binding |
|---|---|---|
| Task envelope | `schemaVersion: 1`; stores `policyVersion` string only | New schema version carries immutable `policyReleaseId` and `policyManifestDigest`; preserve V1 bytes |
| Task action digest | Canonical projection includes `policyVersion` only | New digest domain/schema includes both release ID and manifest digest; never change V1 canonical bytes |
| Execution plan | `schemaVersion: 1`; stores `policyVersion`; validator compares string equality then looks up `AGENT_CAPABILITIES` | New plan version binds exact task release ID/digest and resolves capabilities only through that release |
| Action manifest | `schemaVersion: 1`; stores `policyVersion`; validator checks string equality and looks up current registry | New manifest version binds release ID/digest; preserve V1 parser/digest semantics and keep `dispatchable: false` |
| Human approval evidence | `schemaVersion: 1`; stores `policyVersion`; evaluator compares the string | New evidence version and ledger projection bind release ID/digest as well as action digest; V1 remains historical/read-only |
| Task-bound approval | Passes task policy-version string to evaluator | Resolve task-pinned release and require exact release ID/digest equality across task, action and approval |

Source review confirms that the current action digest, execution plan, action manifest and approval evidence do not carry the immutable policy manifest digest. String equality does not establish that two artifacts were governed by the same immutable authorization rules.

## 4. Canonical compatibility rules

1. Do not add fields to schema V1 and then recompute old digests. V1 task envelopes, task action digests, execution plans, action manifests, approval evidence and V2 delegation canonical bytes retain their historical interpretation.
2. New schema versions must bind the pair `(policyReleaseId, policyManifestDigest)`; a release ID alone is not sufficient.
3. A task's release pair is server-selected. Browser input cannot select or override it.
4. Every downstream artifact must match the exact pair pinned by its task. No fallback to the current process-global registry or an alias such as `latest`.
5. Test-only IDs (`policy-v1`, `policy-v3`) must be served by explicitly injected test resolvers, not production aliases.
6. A historical V1 artifact whose identifier cannot be resolved to an exact immutable release remains unresolved. Do not infer its policy from today's registry or retroactively authorize it.
7. Policy-release binding is independent of the unresolved delegation nonce-at-rest/versioning gate. Both remain prerequisites to Mission DAG DDL.

## 5. Ordered implementation dependency

1. Freeze the canonical manifest contract and maintain executable golden-vector/source-parity tests (authored; execution remains pending), including independent expected digest, ordering invariance, description-only invariance and authorization-field sensitivity.
2. Define new task envelope schema and task action digest version together; preserve V1 parser and bytes.
3. Implement a server-only immutable release resolver with unknown-ID/digest mismatch/no-fallback tests.
4. Integrate the resolver into task factory and active task authorization/read-prepare routes as the first runtime slice.
5. Version and align execution plan, action manifest, approval evidence, task-bound approval, and delegation V2 contracts; preserve all V1/V2 canonical forms.
6. Reconcile database release records and all release-pair references with the five-table Mission DAG design, nonce decision, migration numbering and D1 trigger/batch matrix.
7. Only after the design gates are reviewed, propose DDL and runtime implementation. No policy activation or dispatch is implied.

## 6. Verification boundaries

**Completed in this audit:** exact source inspection; candidate field completeness and nine-ID source parity comparison; independent Python SHA-256 recomputation matching the declared digest; resolver source implementation; authored golden-digest, source-parity, ordering, description-invariance and authorization-field-sensitivity tests.

**Not performed:** Bun tests, TypeScript checks, active-route resolver integration, D1 adapter or migration/replay, hosted DB inspection, historical row inventory, policy approval/activation, dispatch, merge or deployment.

This audit supersedes the earlier statement in `AI-POLICY-RELEASE-IMMUTABILITY-DESIGN-20261118.md` that the candidate digest had not yet been independently recomputed. The candidate remains unapproved and inactive.
