# SWENETR Mission DAG D3c Admission-Writer and Digest Hardening Review

**Date:** 2026-11-16  
**Status:** Source-review addendum; design only  
**Reviewed HEAD:** `eb86deed47003099b170f2924aae12a41f53ce2c`  
**Scope:** V2 grant canonicalization, capability-policy authority, and D3 persistence admission boundary

## 1. Evidence inspected

The review fetched the exact-HEAD versions of:

- `src/lib/ai/agent-delegation-contract-v2.ts`
- `src/lib/ai/task-contract.ts`
- `src/lib/ai/capability-registry.ts`
- `tests/ai-agent-delegation-contract-v2.test.ts`
- Existing AI persistence migrations 0186, 0187, 0189, 0190, 0199, 0200, 0204, 0205 and 0206.

This is static source inspection. No test command, local D1 harness, migration, runtime writer, scheduler or database was executed or changed.

## 2. Finding D3C-01 — digest resource ordering uses locale-sensitive comparison

The V2 canonical serializer sorts resource tuples using:

`resourceKey(a).localeCompare(resourceKey(b))`

The canonical digest is intended to be reproducible across issuance, validation, deployments and future implementations. Default `localeCompare` ordering is locale-sensitive and is not an explicit byte/code-unit ordering contract. The current test suite derives and verifies digests using the same implementation, so it does not detect a cross-runtime ordering disagreement.

**Required before D3c implementation:**

1. Specify one locale-independent comparator for canonical resource keys (for example, explicit UTF-16/code-unit lexical comparison).
2. Add fixed canonical serialization and SHA-256 test vectors, including multiple resources whose keys differ by case and punctuation, and absent versus present `expectedVersion`.
3. Verify the same vectors in the production runtime and test runtime.
4. Treat any change to canonical bytes as a V2 compatibility decision; do not silently change an already-persisted digest contract.

This is a source-level determinism risk, not evidence of a currently corrupted grant or a demonstrated digest collision.

## 3. Finding D3C-02 — capability policy is server-authoritative, not SQL-recomputable

`validateAgentDelegationV2` resolves capability IDs against the in-process `AGENT_CAPABILITIES` registry and checks each registered capability's risk, mode, resource types and `executionEnabled` flag. Those policy attributes are not present as an authoritative relational registry in the proposed D3 tables.

Therefore, the D3 SQL layer can enforce persisted task/grant subset relationships and immutable context, but it cannot independently prove that a capability ID is currently registered or that its current registry attributes satisfy the grant. The D3 design must not describe those checks as SQL-enforced.

**Required admission-writer contract:**

- The trusted server must validate the exact parent envelope, child envelope, grant and authenticated requester using V2 immediately before constructing the D1 batch.
- The same server boundary must resolve every capability against the authoritative registry and reject unknown, critical, execute-mode, execution-enabled or resource-type-incompatible capabilities.
- The writer must compare the supplied parent version to the persisted parent row inside the same atomic admission batch; the earlier TypeScript read is not sufficient.
- The persisted `policy_version` must identify the policy/registry interpretation used for admission. If registry changes can occur without changing `policy_version`, define an explicit capability-registry version binding before persistence is implemented.
- SQL independently enforces every invariant derivable from persisted task/grant rows; server-only policy checks must be listed separately in the writer's trust-boundary contract.

## 4. Existing migration interactions rechecked

The inspected migrations support the current D3 boundaries:

- 0186 makes task identity/envelope immutable and task events append-only.
- 0187 requires legal versioned state transitions and an initial version-zero queued event.
- 0189/0190 bind immutable read/prepare results to persisted task scope and validity windows.
- 0199 serializes result insertion against inactive/terminal task states.
- 0200 prevents read/prepare timeout before expiry or after a result exists.
- 0204 requires a mode-matching persisted result before successful completion.
- 0205 requires every task to begin queued at version zero.
- 0206 restricts a task with a successful persisted result to recovery-safe completion transitions.

These guards reinforce the proposed child-first queued insertion and the prohibition on admitting descendants after parent result persistence. They do not provide mission membership, delegation grants, nonce uniqueness, revocation or cross-task edges.

## 5. D3c acceptance additions

Add these cases to the existing D3 test matrix before authoring migration 0207:

1. Fixed V2 canonical byte and digest vectors, independent of host locale.
2. Same vector verified in Bun and the deployed Worker runtime.
3. Capability removed/unknown at admission is rejected.
4. Capability mode, risk, resource type or execution flag changed under an unchanged policy version is rejected or blocked by an explicit version mismatch.
5. A stale TypeScript parent snapshot cannot pass when the persisted parent version changes before the D1 batch.
6. All server-only capability checks are repeated at the final trusted admission boundary; SQL-only assertions are separately enumerated.
7. A D1 batch failure at any admission statement leaves no task, queued event, grant, grant event, membership or edge partially committed.

## 6. Disposition

- D3 remains a five-table logical design; this review does not add tables or columns.
- V1 delegation remains unchanged.
- V2 remains non-dispatchable; no scheduler, external tool use, execute mode or business command is enabled.
- No migration 0207 is authored or approved by this review.
- The local-only D1 harness remains unexecuted and is still a prerequisite before D3c.
- No financial, commerce, wallet, TAHAWY, FX, payout, deployment, merge or publication behavior was changed.
