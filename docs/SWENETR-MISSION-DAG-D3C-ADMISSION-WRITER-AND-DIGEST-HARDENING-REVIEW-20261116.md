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


## 7. Finding D3C-03 — mission rows can be committed without root membership

The logical model requires every mission to have exactly one root task and a corresponding `root` membership. The proposed root admission sequence inserts `ai_missions` and then inserts the root membership as a separate statement in the D1 batch. A batch writer can make those statements atomic, but the current table/trigger contract does not itself prevent another permitted SQL writer from inserting a mission row and omitting the membership statement.

SQLite has no general deferred commit trigger that can assert the reverse relationship at transaction commit. A partial unique index can enforce *at most one* root membership, not *at least one*.

**Preferred D3c enforcement:** an `AFTER INSERT ON ai_missions` trigger inserts the deterministic root membership. The membership guard validates that the new row's task ID equals `root_task_id`, and append-only guards prevent removal. The root admission batch then needs only task row, queued event and mission row; the trigger creates the membership in the same statement/transaction. If this design is rejected, explicitly classify mission-root completeness as a trusted-writer-only invariant rather than a database-enforced invariant.

## 8. Finding D3C-04 — a grant can be committed without child membership

The proposed child sequence inserts the grant (whose trigger creates the `granted` event) and then inserts the child membership. The grant guard checks that the parent is a member and that the child task exists, but the current contract does not require the child membership to be created by the grant statement itself. A caller that inserts only the grant can therefore leave a grant/event pair whose child is not a mission member.

**Preferred D3c enforcement:** extend the grant `AFTER INSERT` trigger to create both (a) the deterministic `granted` event and (b) the exact `delegated_child` membership. The membership guard then validates the already-inserted grant tuple. The grant insert fails atomically if either derived row cannot be inserted. The child admission batch becomes child task, queued event, grant; cross-task edges follow after all endpoint memberships exist. This removes the optional intermediate state and makes grant-to-membership completeness a database invariant.

If trigger responsibilities are kept separate, document the converse invariant as trusted-writer-only and add a database reconciliation query/test that detects grants without matching memberships. Do not claim the database enforces one complete child admission unless this gap is closed.

## 9. Revised atomic admission sequence

Subject to D3b approval of trigger-generated membership rows:

**Root**
1. Insert root task (`queued`, version 0).
2. Insert the version-zero queued state event.
3. Insert the mission row.
4. The mission `AFTER INSERT` trigger inserts the sole root membership; its guard verifies mission ID, tenant, root task, requester/policy/correlation context.

**Delegated child**
1. Insert child task (`queued`, version 0).
2. Insert the version-zero queued state event.
3. Insert the immutable delegation grant.
4. The grant `AFTER INSERT` trigger inserts exactly one deterministic `granted` event and exactly one matching delegated-child membership.
5. Insert cross-task edges only after both endpoint memberships exist.

The complete operation remains one D1 `batch()`. Every trigger-generated row participates in statement/batch rollback. The writer must not also insert duplicate membership or grant-event rows manually.

## 10. Additional D3c acceptance criteria

- Direct mission insertion cannot leave a mission without its root membership.
- Direct grant insertion cannot leave a grant without its creation event and matching child membership.
- Trigger-generated root/child memberships have deterministic identity and exact tenant/mission/task role binding.
- A failure in either membership trigger rolls back the parent mission/grant insert and every preceding statement in the D1 batch.
- Direct attempts to duplicate or manually forge trigger-owned membership/event rows fail.
- Append-only guards prevent removal of the only root or delegated-child membership.
- Reconciliation queries return zero orphan mission rows, orphan grants, or mismatched memberships after every accepted batch.



## 11. Concrete relational and JSON enforcement contract

This section narrows the five-table design into SQL-level requirements without authoring an executable migration.

### 11.1 Tenant-safe foreign-key shape

Every tenant-owned relation must carry the tenant key through the relationship, not rely only on a globally unique identifier in application code.

- Add parent-key unique indexes required by SQLite composite foreign keys: `ai_task_runs(task_id, tenant_id)`, `ai_missions(mission_id, tenant_id)`, and where needed `ai_agent_delegations(grant_id, mission_id, tenant_id)`.
- Membership references both `(task_id, tenant_id)` and `(mission_id, tenant_id)`.
- Grant references both parent and child `(task_id, tenant_id)` pairs and its `(mission_id, tenant_id)`.
- Dependency edges reference both endpoint task/tenant pairs and mission/tenant.
- Enable and verify foreign-key enforcement on every D1 connection path; do not assume that declared FKs alone prove enforcement if the connection setting is disabled.
- Keep `child_task_id` unique and `(tenant_id, nonce)` unique. Keep membership `task_id` primary-keyed to prevent cross-mission reuse.

The redundant tenant columns are intentional integrity keys, not denormalized display fields.

### 11.2 JSON storage guards

For `resources_json` and `capability_ids_json`, require:

- `json_valid(...)` and exact top-level JSON type `array`.
- Resource count 1–50; capability count 1–30.
- Every resource item is an object with string `type`, `id`, and `tenantId`; optional `expectedVersion` is either absent or a non-empty bounded string.
- Every resource `tenantId` equals the grant tenant.
- Resource tuples are unique by the contract identity `(type,id,tenantId)`; expected-version equality is a separate exact-scope comparison, not a way to create two identities for the same resource.
- Every capability item is a bounded non-empty string and unique.
- Compare grant resources to parent resources and child resources to grant resources by `type`, `id`, `tenantId`, and `COALESCE(expectedVersion,NULL)`. Do not compare raw JSON text or array order.
- Compare capability arrays as set membership using `json_each`; do not compare serialized JSON strings because order is not semantically significant.

The server remains responsible for validating the full strict Zod object shape and digest before the batch. SQL guards are defense-in-depth over the persisted JSON representation.

### 11.3 Mission requester is not automatically the root task principal

The task envelope's `principal` identifies the task principal. V2's `requester` is separately supplied as the authenticated requester. These are not guaranteed to be the same identity: a task may run under an agent principal on behalf of a human or system requester.

Therefore:

- Root mission admission must take requester identity from the authenticated server context, not infer it from `ai_task_runs.principal_kind/principal_id`.
- Persist that identity in `ai_missions.requester_kind/requester_id`.
- Each V2 grant's requester snapshot must equal the mission requester tuple.
- The child task principal must equal `delegate_agent_id`; the parent task principal must be agent and equal `delegated_by_agent_id`.
- Do not add a SQL equality requirement between mission requester and root task principal.
- A writer must authenticate the requester independently; matching a stored requester tuple is not authentication.

This resolves an ambiguity in the earlier phrase "root task requester snapshot" without changing the task envelope contract.

### 11.4 Policy-version binding must be immutable and meaningful

The existing task contract carries `policyVersion`, while the capability registry entries have a local `version: 1`. The grant schema does not separately persist a registry digest/version. Before D3 admission is implemented, choose one of these explicit contracts:

1. Define `policyVersion` as an immutable release identifier that includes the exact capability-registry version/digest used for validation; or
2. Add a separate `capability_registry_version`/digest to the V2 grant schema and canonical digest, which would require a separately versioned V2 contract change.

Do not assume the current free-form `policyVersion` automatically changes whenever capability attributes change. Until this is resolved, the trusted writer must load the exact policy release named by the task/grant and reject an unavailable or mismatched release.

### 11.5 Cycle guard without delimiter-based path encoding

For a proposed edge `predecessor → successor`, a cycle exists exactly when the existing graph already contains a path `successor → predecessor`.

Use a recursive CTE whose recursive row is only the reached task ID and whose recursion uses `UNION` (distinct), not `UNION ALL` with delimiter-concatenated IDs. Conceptual form:

```sql
WITH RECURSIVE reachable(task_id) AS (
  SELECT NEW.successor_task_id
  UNION
  SELECT edge.successor_task_id
  FROM ai_mission_dependency_edges AS edge
  JOIN reachable
    ON edge.predecessor_task_id = reachable.task_id
  WHERE edge.mission_id = NEW.mission_id
    AND edge.tenant_id = NEW.tenant_id
)
SELECT EXISTS (
  SELECT 1 FROM reachable
  WHERE task_id = NEW.predecessor_task_id
);
```

Reject the insert when this expression is true. Also reject self-edges and endpoints not already members of the same mission. Because a D1 batch executes statements in order, each subsequent edge trigger sees earlier edges inserted by that same batch; a later cycle-forming edge aborts the batch. Validate this exact CTE on the project's pinned SQLite/D1 engine before implementation.

### 11.6 Revocation and time boundary

- Grant validity is the half-open interval `issued_at <= now < expires_at`; parent and child task expiry are also exclusive upper bounds.
- Grant insert must reject an issue time earlier than the parent's creation, a grant expiry later than the parent's expiry, a child creation outside the grant interval, and a child expiry later than grant expiry.
- A delegated parent is eligible only if its own parent grant exists, is unrevoked and unexpired at the new grant's `issued_at`; root membership is the only no-parent-grant exception.
- Revocation insert must use `event_id = revocation_ref`, occur no earlier than `issued_at`, and be unique per grant. The server authenticates the revocation actor; SQL validates shape and linkage only.
- Admission and revocation racing on the same grant must serialize through D1 writes. The writer must treat a failed compare/guard as a conflict and re-read; it must not retry with a newly minted grant identity automatically.

## 12. Remaining design decisions before executable SQL

1. Freeze the exact policy-release / capability-registry version binding.
2. Resolve V2 canonical sorting and publish fixed digest vectors before any grant digest is persisted.
3. Confirm D1/SQLite support and behavior for the composite-FK, trigger-generated membership and recursive-CTE cycle guard on the pinned runtime.
4. Define a deterministic identity format and length for generated root membership, child membership and `granted` event records; keep all generated IDs within existing column bounds.
5. Define exact root requester acquisition and persistence as the authenticated requester, separate from task principal.
6. Define lost-ack idempotency readback keys for root mission admission and child grant admission; preserve the same task/grant/mission IDs on retries and reject conflicting payloads.
7. Complete the D1 test matrix for foreign-key enforcement, malformed JSON, subset equality, trigger rollback, revocation races, graph cycles and exact digest vectors.

No D3 table count change is proposed. These are contract clarifications and acceptance gates, not an executable SQL migration.


## 13. Local SQLite cycle-guard syntax/behavior smoke test — 2026-11-16

The proposed recursive CTE trigger predicate was executed in an isolated in-memory SQLite database using SQLite `3.46.1` (Python sqlite3). The test used the same reached-task-ID CTE shape with `UNION` deduplication and mission/tenant scoping.

Observed outcomes:

- A valid forward chain A→B→C→D was accepted.
- An attempted C→A edge was rejected as a cycle.
- A three-edge transaction A→B, B→C, C→A aborted on the third edge; after rollback, zero rows from that transaction remained.
- An edge in a separate mission was not treated as part of the first mission's reachability graph.

This is a local SQLite syntax/logic smoke test only. It does NOT establish compatibility with the repository's pinned Cloudflare D1 SQLite runtime, D1 `batch()` behavior, trigger execution order under D1, or migration readiness. The exact-head `scripts/test-d1-local.sh` remains unexecuted and mandatory before migration 0207.

## 14. Canonical schema sequence reconciliation

The canonical D3 document's earlier Sections 3.4 and 4.1–4.2 have been reconciled with the D3c trigger-owned completion rule:

- Mission insertion creates root membership automatically; the writer must not insert it separately.
- Grant insertion creates both the deterministic `granted` event and delegated-child membership; the writer must not insert either separately.

The consolidated Section 5 remains the complete D3c reference. No runtime code or executable migration was changed.


## 15. Finding D3C-05 — persisted task columns and envelope JSON need explicit parity guards

Migration 0186 defines both relational task columns (`task_id`, `tenant_id`, `principal_kind`, `principal_id`, `mode`, `idempotency_key`, `approval_ref`, timestamps) and an immutable `envelope_json` constrained by `json_valid`. The inspected migration does not, by itself, establish full equality between every relational identity column and its corresponding envelope field. Other migrations add guards for specific plan/result operations, but D3 admission must not assume every task row is a fully validated envelope merely because JSON parses.

**Required D3 trigger checks for every task participating in a mission/grant:**

- `json_extract(envelope_json,'$.taskId') = task_id`.
- `json_extract(envelope_json,'$.tenantId') = tenant_id`.
- `json_extract(envelope_json,'$.principal.kind') = principal_kind` and `principal.id = principal_id`.
- `json_extract(envelope_json,'$.mode') = mode`, with mode restricted to `read` or `prepare`.
- `policyVersion` and `correlationId` must be present as bounded text and equal the mission/grant context.
- `createdAt` and `expiresAt` must be valid timestamps, with expiry strictly later than creation; row `created_at` must represent the same creation instant.
- For the root task, require `json_type(envelope_json,'$.parentTaskId') = 'null'`; do not treat a missing key as equivalent to the required explicit JSON null.
- For a delegated child, require `json_type(envelope_json,'$.parentTaskId') = 'text'` and exact equality to the relational grant parent task ID.
- Optional `idempotencyKey` and `approvalRef` must be checked against their relational columns where those columns are used; missing optional fields must not become a source of conflicting identity.

The trusted server still runs the strict Zod envelope schema. These SQL checks are necessary because the durable table currently guarantees valid JSON and immutable identity, not the entire Zod schema or all column/JSON parity. A D3 membership/grant trigger must independently validate every field it relies on.

This is a design finding; no existing migration was altered.


## 16. Trigger-owned admission smoke test and stale-sequence reconciliation — 2026-11-16

The canonical D3 design's older Section 4.4 manual-insert sequence was stale relative to the accepted D3c trigger-owned completion rule. It has now been rewritten: root membership is mission-trigger-owned; delegated-child membership and the granted event are grant-trigger-owned. The writer must not insert those derived rows manually.

A separate in-memory SQLite 3.46.1 smoke test exercised a minimal relational model with foreign keys enabled and the proposed trigger ownership pattern:

- Valid root mission insertion created exactly one root membership.
- Valid grant insertion created exactly one deterministic granted event and one delegated-child membership.
- A forced deterministic grant-event ID collision caused the grant insert to abort; after rollback, the attempted grant, its event and its child membership were all absent.
- A forced root-membership primary-key collision caused mission insertion to abort; after rollback, the attempted mission row was absent.

This validates basic SQLite trigger/statement rollback behavior for the tested minimal schema only. It does not validate the complete proposed D3 schema, composite-FK coverage, D1 batch() semantics, Cloudflare's SQLite runtime or the exact repository local D1 harness. No executable migration or runtime writer was changed.


## 17. D3 design-gate resolutions — 2026-11-16

The canonical D3 schema now resolves three previously open design items without changing the V2 grant payload:

1. **Policy binding:** `policy_version` is defined as an immutable policy-release identifier whose retained release artifact pins the exact capability-registry content/version. The admission writer must load that exact release and reject missing/mismatched releases. Capability-semantic changes require a new policy release ID. This is a design contract; the repository does not yet contain a persisted policy-release registry or writer implementation.
2. **Trigger identities:** no synthetic membership ID is needed because `task_id` is the membership primary key. The generated grant event ID is `grant:<grant_id>` (42 characters for a UUID grant ID), within the existing 160-character event-ID bound.
3. **Lost acknowledgements:** root retries preserve mission/root-task IDs; child retries preserve grant/child/parent IDs and tenant-scoped nonce. Readback compares the full immutable tuple; exact match is idempotent success, mismatch is a hard conflict. No replacement IDs or nonce rotation on retry.

The schema also now requires a composite `(grant_id, mission_id, tenant_id)` membership-to-grant foreign key for delegated members, with root `grant_id` NULL and delegated `grant_id` required. The child-membership trigger additionally checks the grant's child task equals the membership task.

Still open before executable SQL: fixed cross-runtime V2 digest vectors and locale-independent canonical ordering; exact Cloudflare D1 validation of composite FKs, trigger ownership, recursive cycle guard and batch rollback; full exact-head local D1 harness. No migration 0207 or runtime writer was created.


## 18. D3C-01 canonical digest remediation — 2026-11-17

The V2 digest implementation and its tests now address the locale-sensitive ordering finding at source level:

- Resource tuple keys are sorted with explicit JavaScript string relational comparison (`<` / `>`), which is locale-independent UTF-16 code-unit ordering; `localeCompare` is no longer used for canonical resource order.
- Capability IDs retain JavaScript's default array sort, which is also locale-independent UTF-16 code-unit ordering.
- The canonical object field order, resource projection (`expectedVersion ?? null`), compact `JSON.stringify` serialization and UTF-8 SHA-256 input remain unchanged. This is a determinism correction, not a grant-payload/schema-version change.
- Tests pin four fixed SHA-256 vectors: the default single-resource grant; a two-resource/two-capability grant with reversed input order; case-distinct resource IDs (`A` versus `a`); and punctuation-distinct IDs (`item_10` versus `item-10`) with absent versus present `expectedVersion`. Each multi-resource vector is also checked with reversed input order.
- The fixed vector values were independently recomputed from the inspected canonical preimage shape using a separate SHA-256 implementation. This is supporting vector review, not a substitute for running the repository tests.

**Verification snapshot at the time of the original Section 18 review:** CircleCI's `ci/circleci: verify` status for commit `c2e07f605974fea5af8e9e8fb05268fcf3f5d2b2` was reported as `pending`. This is a historical snapshot, not the current branch-head status; see Section 19 for the later exact-head check. The repository's Bun test suite, deployed Worker runtime vector check and exact-head D1 harness have not been executed in this session. Do not mark D3C-01 test-verified or unblock migration 0207 until those checks pass.

No migration, persistence writer, policy registry, scheduler, dispatch, commerce or financial behavior was changed.


## 19. Migration-runner and duplicate-prefix evidence — 2026-11-17

The repository's local D1 harness and Wrangler configuration were inspected to resolve the migration-order question before allocating a new sequence:

- `wrangler.d1-test.jsonc` binds only the placeholder database ID `00000000-0000-0000-0000-000000000000`, names the database `swenetr-d1-test-only`, and explicitly sets `migrations_dir: "migrations"`.
- `scripts/test-d1-local.sh` requires that exact test-only configuration, rejects commands lacking `--local` and rejects `--remote` / `--preview`. It invokes `wrangler d1 migrations apply` twice, then `migrations list`, queries `d1_migrations`, and checks that every checked-in SQL filename is represented in the applied ledger. It also performs schema/trigger smoke checks against that local database.
- Migration inventory remains 213 SQL files. Duplicate numeric prefixes are present, including two distinct full filenames under 0201 and two under 0202. The migration ledger check matches the full migration filename (minus `.sql`), so the numeric prefix alone is not the identity used by this repository's verification loop.
- The local harness is an explicit path to verify replay and full-ledger coverage, but it was inspected, not executed in this session. Therefore it does not establish that a clean apply, second apply, or upgrade from an already-migrated D1 database currently succeeds.
- The inspected GitHub Actions `verify.yml` runs install, UI/adaptation checks, typecheck, unit tests and build; it does not invoke `bun run test:d1:local`. A green ordinary Verify workflow would therefore not substitute for the D1 migration replay/upgrade gate.
- The standard `wrangler.jsonc` is documented as a build/dev placeholder and does not declare an active D1 binding or migration directory. The local test config is the only migration-dir declaration found in this inspection. No production/hosted migration ledger or generated deploy config was accessed.

**Decision:** do not allocate migration 0207 yet. Before a forward-only correction to the paired 0192/0196 guards, run the local D1 harness on the exact candidate head and add explicit upgrade coverage from a database with the current 0192/0196 migrations already recorded. The in-memory execution-plan test setup must also include the new migration. Preserve all existing trigger protections and test all nine capability/resource pairs plus invalid operation/resource/scope cases.

Exact current branch head at inspection: `1a2dc44206e2e783fa0b6d1b9b9e01a4cfa91aa0`. CircleCI `ci/circleci: verify` is `pending`; no local Bun tests or D1 harness were run. No migration, runtime source, test, database, merge or deployment was changed.


## 20. Paired SQL capability/operation/resource parity — forward-fix acceptance matrix — 2026-11-17

The current registry contains nine capabilities. The two independent SQL boundaries encode different parts of the same policy and must be updated together:

| Capability ID | Required operation in 0192 | Required resource type in 0196 |
| --- | --- | --- |
| `catalog.public.read` | `read` | `public_catalog_product` |
| `merchants.public.directory.read` | `read` | `public_merchant_summary` |
| `platform.public.stats.read` | `read` | `public_platform_stats` |
| `orders.customer.timeline.read-own` | `read` | `customer_order` |
| `orders.customer.read-own` | `read` | `customer_order` |
| `orders.merchant.timeline.read-own` | `read` | `merchant_order` |
| `orders.merchant.read-own` | `read` | `merchant_order` |
| `inventory.merchant.read-own` | `read` | `merchant_inventory` |
| `supplier.workspace.prepare` | `prepare` | `supplier_workspace` |

This matrix was derived by cross-reading the checked-in `AGENT_CAPABILITIES` registry and the existing five-entry CASE expressions in migrations 0192 and 0196. The four omitted IDs are the two public-read capabilities and the customer/merchant order-timeline capabilities. This is source-level evidence; no SQL acceptance test has yet been executed.

### Required forward-only migration shape

- Preserve historical migrations 0192 and 0196 unchanged. The correction must be a new uniquely named forward migration after the migration-runner and applied-ledger gate is satisfied.
- Drop and recreate `trg_ai_execution_plan_content_guard` from 0192 with the complete existing predicate set intact. Change only the capability-to-operation CASE mapping to include all nine entries above. Keep the task-envelope capability-membership check, read/prepare operation restriction, resource-in-task-scope check, dependency existence check, recursive cycle rejection, plan identity/digest checks and abort behavior.
- Drop and recreate `trg_ai_execution_plan_capability_resource_guard` from 0196 with all nine capability/resource pairs above. Keep the independent timestamp-consistency guard untouched.
- Do not weaken the 0195 resource expected-version guard, unique step ID guard, or 0197 shape/timestamp guards. Do not make `ELSE` permissive; unknown capability IDs must continue to be rejected.
- Keep all capability modes read/prepare only and execution disabled. This change is policy-parity repair, not authorization expansion or dispatch activation.

### Required test additions and acceptance

1. Keep the current TypeScript registry-to-0196 test and add a distinct registry-to-0192 operation-map parity test covering all nine capabilities.
2. Prefer a single test-side expected tuple derived from the registry (`id`, `mode`, each `resourceType`) and assert the SQL operation and resource maps independently; do not copy a second hand-maintained list of capability IDs into tests if a registry-derived expectation can be used.
3. Positive SQL insertion coverage: one valid read/prepare plan for every registered capability/resource pair, using a task envelope whose capability list and resource scope contain the exact pair.
4. Negative SQL coverage: unknown capability, known capability with wrong operation, known capability with wrong resource type, in-scope but capability-incompatible resource, out-of-scope resource, and `execute` operation. Each must abort at the database boundary.
5. Preserve existing dependency, cycle, identity/digest, expected-version, timestamp, shape, immutability and task-binding rejection tests.
6. Add the forward migration to the in-memory `tests/ai-execution-plan.test.ts` setup only when the migration exists. Verify the complete migration chain from clean state and an upgrade state with 0192/0196 already applied; then apply the migration a second time through Wrangler and compare the complete filename ledger.
7. Run `bun run test`, `bun run test:d1:local`, typecheck/build and exact-head CI. A normal GitHub Verify workflow does not run the local D1 harness; report its evidence separately.

### Allocation and safety gate

Migration 0207 remains unallocated. The inspected Wrangler pin (4.151.1) and local harness narrow the sequence uncertainty, but this review did not execute the local harness or inspect any hosted D1 ledger. Do not infer production/preview applied history from the repository tree. Do not edit historical migrations, mutate a remote database, merge PR #76 or deploy as part of this repair.

No runtime source, executable migration, test, D1 database or commerce/financial behavior was changed by this design addition.
