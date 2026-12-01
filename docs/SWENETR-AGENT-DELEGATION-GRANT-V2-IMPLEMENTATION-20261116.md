# SWENETR Delegation Grant V2 Contract — Implementation Record

**Date:** 2026-11-16  
**Status:** Pure contract implementation committed; CI pending; persistence and dispatch remain disabled.  
**Branch:** `docs/core-architecture-boundary-map-20261114`

## Delivered

- Added `src/lib/ai/agent-delegation-contract-v2.ts` as a separately versioned V2 contract. Existing V1 schema, validator and persisted V1 interpretation are unchanged.
- V2 binds a grant to grant/mission/parent/child UUIDs, delegator/delegate identities, authenticated requester snapshot, tenant, exact resource tuples (type, ID, tenant, expected version), capability IDs, read/prepare mode ceiling, registered risk ceiling, policy version, parent task version, correlation ID, nonce, issue/expiry times, revocation reference and SHA-256 integrity digest.
- The validator requires trusted caller context for the mission ID, authenticated requester and current persisted parent task version. It rejects stale parent versions, cross-tenant resources, resource/type/version expansion, capability expansion, unknown capabilities, incompatible capability resource types, mode/risk escalation, execute-mode delegation, invalid time windows and digest mismatch.
- The V2 decision always returns `dispatchable: false`. The digest is an integrity checksum, not a cryptographic issuer signature or proof of authenticated agent identity.
- Added focused tests for the accepted strict-subset path and denial cases across requester, mission/child linkage, parent version, tenant, resource tuple, capability, mode, risk, execution, time and digest boundaries.

## Explicitly not delivered

This pure validator does not persist grants or nonce uniqueness, authenticate agent credentials, query revocation state, issue revocation events, create child tasks, bind a mission to a database row, perform atomic D1 admission, schedule dependencies, invoke agents, or dispatch commands. A `revocationRef` is a bound reference only; revocation is not considered enforced until an authoritative persisted event is checked at the database boundary.

## Compatibility and release boundary

- V1 remains unchanged; V2 is explicit and is not a reinterpretation of V1 records.
- No migration was created or applied. Migration numbering and existing migration history require a dedicated full-sequence review before D3.
- No task ledger, capability registry, financial logic, commerce writer, payout, owner policy, UI journey, deployment or publication was changed.
- Local test execution is not claimed. The focused Bun test file is committed; exact-head CircleCI is the required verification source.
- The next safe stage is a review of V2 contract edge cases and test results, then a complete D3 migration-sequence/trigger audit before any persistence schema is proposed.


## V2 scope consistency follow-up — 2026-11-18

A follow-up regression review found that V2 previously checked a delegated capability against the grant's resources but not against the child task's narrowed resource list. The validator now rejects a child capability unless at least one child-scoped resource has a resource type registered for that capability (`capability_resource_mismatch`). Source commit: `9d5d7a6be9d572c12675429b0f20d8713fd8046f`; regression test commit: `6fbce28e8203e0441c5465650a5168c5a67bd32b`. This is a pure-contract hardening only; no persistence or dispatch is added. Test source was fetched after commit but not executed.


## V2 child scope coverage completed — 2026-11-18

The follow-up now checks both directions: every child capability has at least one compatible child-scoped resource, and every child-scoped resource is covered by at least one child capability. This rejects both orphan capability and orphan resource declarations using `capability_resource_mismatch`. Source commits `9d5d7a6`, `9b5ee28`; test commits `6fbce28`, `feafff9`. The regression tests were source-inspected but not executed. No persistence, revocation, child creation or dispatch was introduced.


### Child capability/resource rule tightened to match active authorization semantics — 2026-11-18

A further cross-check of `src/lib/ai/task-authorization.ts` shows `authorizeAiTask` evaluates every declared capability against every resource in the task's scope (nested capability/resource loops). The V2 child contract was therefore tightened beyond simple one-to-one coverage: each capability retained by the child must permit every resource type in the child's narrowed resource scope. This conservative all-pairs rule avoids accepting a child envelope that V2 considers valid but the existing task authorization path would reject. The reverse “every resource is covered by at least one capability” check is logically implied by the all-pairs rule and non-empty schema arrays, so it was removed to avoid duplicate checks.

Source commit: `63ddfec2a9adea84dc208994c97c0e3bfc647d4c`; test naming/coverage commit: `977e522c1ae92059b4b4c4e47ed1743e5b20a2b5`. The orphan-resource regression case now explicitly describes a resource outside a retained capability's allowed resource-type boundary. Tests remain unexecuted; exact-head CI is pending.
