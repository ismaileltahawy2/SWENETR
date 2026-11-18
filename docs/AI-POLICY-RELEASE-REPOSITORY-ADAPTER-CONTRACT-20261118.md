# AI Policy Release Repository Adapter Contract

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Design contract only; no D1 adapter, SQL, migration, cache or runtime integration.

## 1. Purpose

Define the only permitted persistence boundary for the isolated immutable policy resolver. The resolver must read one exact immutable release record by canonical release ID. It must not select a current release, infer aliases, fall back to the mutable capability registry, or perform writes.

## 2. Read contract

The future server-only adapter exposes one operation:

- Input: one canonical `policyReleaseId`.
- Output: either `null` or one record containing exactly `policyReleaseId`, `manifestDigest`, and `manifestJson`.
- The returned row must come from one consistent database read.

- The durable schema must enforce a unique constraint on `policy_release_id`; the adapter must not rely on application convention alone.
- The adapter should execute one exact-key statement and inspect a bounded maximum of two rows (for example, `LIMIT 2` with a multi-row result API). Zero rows means absent, one means the candidate record, and two means an integrity violation. Do not use a single-row `.first()`/equivalent that silently hides duplicate identities.
- The resolver-facing adapter returns a record only after the cardinality check; a duplicate-row condition must throw/fail closed and be observable in server diagnostics without returning manifest content.
- The same statement/read snapshot must supply the ID, digest and canonical JSON bytes; do not fetch these fields in separate queries that can observe different snapshots.
- A duplicate identity is a database integrity failure, never “pick first”.
- The adapter must not return approval state, current-pointer state, or mutable registry data as if they were manifest content.
- The resolver independently validates exact object shape, canonical JSON bytes, schema, release identity and recomputed digest.

The adapter is a trusted server dependency created inside the server module boundary. Browser input must never provide a repository object, SQL handle, table name, or adapter callback. The adapter must not be dynamically selected by task data.

## 3. Query and failure semantics

The eventual query must use a bound parameter and an exact primary/unique-key predicate. It must not use `LIKE`, prefix matching, case folding, trimming, aliases, `latest`, or a current-pointer join.

Map outcomes distinctly:

| Condition | Adapter/resolver outcome |
|---|---|
| Exact row absent | `release_not_found` |
| Database unavailable, timeout, malformed driver result | `release_unavailable` or `manifest_invalid` as appropriate |
| More than one row for an identity | Integrity failure; fail closed |
| ID differs from requested ID | `identity_mismatch` |
| Stored digest differs from task-pinned digest | `digest_mismatch` |
| JSON is malformed, noncanonical, oversized or schema-invalid | `manifest_invalid` |
| Recomputed digest differs | `digest_mismatch` |

No error path may return an empty capability set as a successful resolution, consult `AGENT_CAPABILITIES`, or retry against another registry.

## 4. Write-side separation

The read adapter has no insert/update/delete methods. Release creation, approval, lifecycle events and current-pointer activation are separate commands with separate authorization and transaction boundaries. No task authorization path may activate or mutate a release.

The immutable content row must reject update, delete, replace and conflict-update behavior at the database boundary. The approval and lifecycle tables are append-only. The current pointer is the only mutable selector and is read only by a future trusted task-creation path—not by authorization of an existing task.

## 5. Consistency and caching

- Initial implementation should be uncached until durable readback, invalidation and deployment consistency are proven.
- Any later cache key must be the complete exact pair `(policy_release_id, manifest_digest)`.
- Cache only a resolver-verified immutable result.
- Never cache a current alias or resolve a task from the current pointer.
- A stale or unavailable record must fail closed; stale cache must not silently authorize after a lifecycle denial is introduced.
- Do not decide revocation semantics for already-created/in-flight tasks in the adapter. That remains an owner decision recorded in the registry design.

## 6. Required isolated adapter tests

Before a D1 adapter or migration is proposed:

1. Exact ID lookup returns only the matching row.
2. Parameter binding prevents ID injection and wildcard behavior.
3. Missing ID returns no row; no alias lookup occurs.
4. Duplicate identity is treated as integrity failure.
5. Malformed driver values and oversized manifest text fail closed.
6. The adapter never reads the current pointer or global capability registry.
7. Concurrent immutable-row mutation cannot alter the bytes between read and resolver verification; use one database statement/snapshot.
8. A repository exception cannot be converted into a successful empty policy.
9. V1 task reads remain unchanged and do not invoke this adapter without a separately approved exact mapping.
10. No adapter method exposes write operations to the resolver.

## 7. Current boundary

This contract does not authorize DDL, migrations, D1 access, task-ledger changes, factory/auth integration, policy approval, activation, revocation, dispatch, merge or deployment. The resolver remains a pure isolated utility with synthetic fixture repositories. Bun tests, typecheck, lint and build remain unverified.
